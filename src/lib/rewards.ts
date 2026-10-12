import { createHash } from "crypto";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { bitrefillConfigured, createSolInvoice, denominations, giftCardProduct, invoiceStatus, orderRedemption } from "@/lib/bitrefill";
import { encryptSecret } from "@/lib/crypto";
import { MIN_HOLDING_TOKENS, REWARDS_ROUND_MINUTES as ROUND_MINUTES, rpcUrl } from "@/lib/env";
import { verifyLaunched } from "@/lib/launch";
import { connection, solPriceUsd } from "@/lib/solana";
import { SPLIT_SETUP_LAMPORTS, distributeSplit, rewardsKeypair, sendServerTransaction, setupSplit } from "@/lib/split";
import {
  addReward,
  addToken,
  adjustPool,
  listPending,
  listPools,
  listRewards,
  listTokens,
  rewardsStatus,
  setRewardsStatus,
  takePending,
  updateReward,
  type TokenRecord,
} from "@/lib/store";

const TOKEN_DECIMALS = 6;
const MIN_HOLDING = BigInt(MIN_HOLDING_TOKENS) * 10n ** BigInt(TOKEN_DECIMALS);
/** Skip payouts smaller than this; they would mostly pay network fees. */
const MIN_DISTRIBUTE_LAMPORTS = 2_000_000;
/** Bitrefill's markup plus SOL price movement between quote and payment. */
const CARD_PRICE_BUFFER = 1.12;
/** Network fee for paying a Bitrefill invoice, charged to that coin's pool. */
const PAYMENT_FEE_LAMPORTS = 20_000n;

type Holder = { owner: string; amount: bigint };

/** Every wallet holding the coin, merged by owner. Uses Helius DAS when available. */
async function holders(mint: string): Promise<Holder[]> {
  const byOwner = new Map<string, bigint>();
  for (let page = 1; page <= 20; page += 1) {
    const res = await fetch(rpcUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: "holders", method: "getTokenAccounts", params: { mint, page, limit: 1000 } }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json()) as { result?: { token_accounts?: Array<{ owner: string; amount: number | string }> }; error?: { message?: string } };
    if (!body.result) throw new Error(`Holder lookup failed: ${body.error?.message ?? res.status}`);
    const rows = body.result.token_accounts ?? [];
    for (const row of rows) byOwner.set(row.owner, (byOwner.get(row.owner) ?? 0n) + BigInt(row.amount));
    if (rows.length < 1000) break;
  }
  return [...byOwner].map(([owner, amount]) => ({ owner, amount }));
}

/** Wallets eligible for a draw: real wallets (not the curve, pools or other PDAs) above the minimum, minus ARCADES' own. */
export async function eligibleHolders(token: TokenRecord, rewards: string) {
  const excluded = new Set([rewards, token.creatorWallet]);
  return (await holders(token.mint)).filter((item) => {
    if (item.amount < MIN_HOLDING || excluded.has(item.owner)) return false;
    try {
      return PublicKey.isOnCurve(new PublicKey(item.owner).toBytes());
    } catch {
      return false;
    }
  });
}

/** Weighted by balance: each eligible token is one ticket. The seed is public so anyone can re-run the draw. */
export function drawWinner(eligible: Holder[], seed: string) {
  const sorted = [...eligible].sort((a, b) => (a.owner < b.owner ? -1 : 1));
  const total = sorted.reduce((sum, item) => sum + item.amount, 0n);
  let ticket = BigInt(`0x${createHash("sha256").update(seed).digest("hex")}`) % total;
  for (const item of sorted) {
    if (ticket < item.amount) return { winner: item, total };
    ticket -= item.amount;
  }
  return { winner: sorted[sorted.length - 1], total };
}

async function recoverPendingLaunches() {
  for (const pending of listPending()) {
    if (await verifyLaunched(pending.mint, pending.creatorWallet).catch(() => false)) {
      takePending(pending.mint);
      const { expiresAt: _expires, ...rest } = pending;
      addToken({ ...rest, signature: "", createdAt: new Date().toISOString() });
    }
  }
}

/** SOL in the rewards wallet that belongs to no coin's pool: top-ups from the owner, used to migrate older coins. */
async function freeRewardsLamports() {
  const conn = connection();
  const [balance, rent] = await Promise.all([conn.getBalance(rewardsKeypair().publicKey), conn.getMinimumBalanceForRentExemption(0)]);
  const pooled = Object.values(listPools()).reduce((sum, pool) => sum + BigInt(pool.lamports), 0n);
  return BigInt(balance) - pooled - BigInt(rent);
}

async function ensureSplits() {
  const cutoff = Date.now() - 3 * 60_000;
  for (const token of listTokens()) {
    if (token.split || Date.parse(token.createdAt) > cutoff) continue;
    if (!token.splitPrefunded && (await freeRewardsLamports()) < BigInt(SPLIT_SETUP_LAMPORTS) + 50_000n) continue;
    await setupSplit(token).catch((error) => console.error("split setup failed", token.mint, error instanceof Error ? error.message : error));
  }
}

async function distributeAll() {
  for (const token of listTokens()) {
    if (!token.split) continue;
    try {
      const received = await distributeSplit(token.mint, MIN_DISTRIBUTE_LAMPORTS);
      if (received > 0n) adjustPool(token.mint, received);
    } catch (error) {
      console.error("distribute failed", token.mint, error instanceof Error ? error.message : error);
    }
  }
}

async function settleRewards() {
  for (const reward of listRewards()) {
    if (reward.status !== "pending") continue;
    try {
      const invoice = await invoiceStatus(reward.invoiceId);
      const orderId = reward.orderId ?? invoice.orders?.[0]?.id ?? null;
      if (["denied", "blocked", "payment_error"].includes(invoice.status)) {
        updateReward(reward.id, { status: "failed", error: `Invoice ${invoice.status}` });
        adjustPool(reward.mint, BigInt(reward.priceLamports));
        continue;
      }
      if (!orderId) continue;
      const order = await orderRedemption(orderId);
      if (order.status === "delivered" && order.redemption) {
        updateReward(reward.id, {
          status: "delivered",
          orderId,
          secret: encryptSecret(JSON.stringify(order.redemption)),
          deliveredAt: new Date().toISOString(),
          error: null,
        });
      } else if (order.status === "failed" || order.status === "refunded") {
        updateReward(reward.id, { status: "failed", orderId, error: `Order ${order.status}` });
        adjustPool(reward.mint, BigInt(reward.priceLamports));
      } else if (!reward.orderId) {
        updateReward(reward.id, { orderId });
      }
    } catch (error) {
      console.error("reward settle failed", reward.id, error instanceof Error ? error.message : error);
    }
  }
}

async function drawAll() {
  if (!bitrefillConfigured()) return;
  const conn = connection();
  const rewards = rewardsKeypair();
  const [cards, solUsd] = await Promise.all([denominations(), solPriceUsd()]);
  if (!cards.length || !solUsd) return;
  const tokens = new Map(listTokens().map((token) => [token.mint, token]));

  for (const [mint, pool] of Object.entries(listPools())) {
    const token = tokens.get(mint);
    if (!token) continue;
    const poolLamports = BigInt(pool.lamports);
    const poolUsd = (Number(poolLamports) / 1e9) * solUsd;
    const card = [...cards].reverse().find((item) => item.value * CARD_PRICE_BUFFER <= poolUsd);
    if (!card) continue;

    try {
      const eligible = await eligibleHolders(token, rewards.publicKey.toBase58());
      if (!eligible.length) continue;

      const invoice = await createSolInvoice(card, rewards.publicKey.toBase58());
      const cost = invoice.lamports + PAYMENT_FEE_LAMPORTS;
      const [balance, rent] = await Promise.all([conn.getBalance(rewards.publicKey), conn.getMinimumBalanceForRentExemption(0)]);
      if (cost > poolLamports || BigInt(balance) - cost < BigInt(rent)) continue;

      const { blockhash } = await conn.getLatestBlockhash("finalized");
      const seed = `${blockhash}:${mint}:${invoice.id}`;
      const { winner, total } = drawWinner(eligible, seed);

      const paymentSignature = await sendServerTransaction(rewards, [
        SystemProgram.transfer({ fromPubkey: rewards.publicKey, toPubkey: new PublicKey(invoice.address), lamports: invoice.lamports }),
      ]);
      adjustPool(mint, -cost);
      addReward({
        mint,
        symbol: token.symbol,
        winner: winner.owner,
        winnerBalance: winner.amount.toString(),
        eligibleBalance: total.toString(),
        eligibleHolders: eligible.length,
        seed,
        product: giftCardProduct(),
        valueUsd: card.value,
        invoiceId: invoice.id,
        orderId: invoice.orderId,
        priceLamports: invoice.lamports.toString(),
        paymentSignature,
        status: "pending",
        secret: null,
        error: null,
        deliveredAt: null,
        revealedAt: null,
      });
    } catch (error) {
      console.error("reward draw failed", mint, error instanceof Error ? error.message : error);
    }
  }
}

/** Public view for the rewards page: pools per coin and recent draws (never the codes). */
export async function rewardsOverview() {
  const solUsd = await solPriceUsd().catch(() => 0);
  const pools = listPools();
  const usd = (lamports: string | bigint) => (Number(lamports) / 1e9) * solUsd;
  const coins = listTokens()
    .filter((token) => token.split)
    .map((token) => ({
      mint: token.mint,
      name: token.name,
      symbol: token.symbol,
      image: token.image,
      poolUsd: usd(pools[token.mint]?.lamports ?? "0"),
      totalUsd: usd(pools[token.mint]?.totalLamports ?? "0"),
    }))
    .sort((a, b) => b.poolUsd - a.poolUsd);
  const draws = listRewards()
    .slice(0, 40)
    .map((reward) => ({
      id: reward.id,
      mint: reward.mint,
      symbol: reward.symbol,
      winner: reward.winner,
      chance: Number((BigInt(reward.winnerBalance) * 10_000n) / BigInt(reward.eligibleBalance || "1")) / 100,
      eligibleHolders: reward.eligibleHolders,
      valueUsd: reward.valueUsd,
      status: reward.status,
      seed: reward.seed,
      createdAt: reward.createdAt,
    }));
  const status = rewardsStatus();
  return {
    coins,
    draws,
    minHolding: MIN_HOLDING_TOKENS,
    roundMinutes: ROUND_MINUTES,
    product: giftCardProduct(),
    live: bitrefillConfigured(),
    lastRunAt: status.lastRunAt,
  };
}

let running = false;

export async function runRewardsRound() {
  if (running) return;
  running = true;
  try {
    await recoverPendingLaunches();
    await ensureSplits();
    await distributeAll();
    await settleRewards();
    await drawAll();
    setRewardsStatus({ lastRunAt: new Date().toISOString(), lastError: null });
  } catch (error) {
    console.error("rewards round failed", error);
    setRewardsStatus({ lastRunAt: new Date().toISOString(), lastError: error instanceof Error ? error.message : String(error) });
  } finally {
    running = false;
  }
}

const worker = globalThis as unknown as { __arcadesRewardsTimer?: NodeJS.Timeout };

export function startRewardsWorker() {
  if (worker.__arcadesRewardsTimer || process.env.REWARDS_WORKER === "off" || !process.env.WALLET_ENCRYPTION_KEY) return;
  setTimeout(() => void runRewardsRound(), 60_000);
  worker.__arcadesRewardsTimer = setInterval(() => void runRewardsRound(), ROUND_MINUTES * 60_000);
}
