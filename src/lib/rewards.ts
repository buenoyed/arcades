import { PublicKey, SystemProgram } from "@solana/web3.js";
import { bitrefillConfigured, createSolInvoice, denominations, giftCardProduct, invoiceStatus, orderRedemption } from "@/lib/bitrefill";
import { encryptSecret } from "@/lib/crypto";
import { MIN_HOLDING_TOKENS, REWARDS_ROUND_MINUTES as ROUND_MINUTES, rpcUrl } from "@/lib/env";
import { ensureLaunchTable, verifyLaunched } from "@/lib/launch";
import { connection, solPriceUsd } from "@/lib/solana";
import { SPLIT_SETUP_LAMPORTS, distributeSplit, rewardsKeypair, sendServerTransaction, setupSplit } from "@/lib/split";
import {
  addReward,
  addToken,
  adjustCredit,
  adjustPool,
  creditHolders,
  getCredit,
  getToken,
  listCredits,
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
/** Network fee for paying a Bitrefill invoice, charged to the holder's balance. */
const PAYMENT_FEE_LAMPORTS = 20_000n;
const SMALLEST_CARD_USD = 5;
const CARDS_PER_ROUND = 10;

type Holder = { owner: string; amount: bigint };

/** Every wallet holding the coin, merged by owner (Helius DAS). */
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

/** Real wallets (not the curve, pools or other PDAs) holding at least the minimum, minus ARCADES' own. */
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

/**
 * Pro-rata shares. Each wallet counts with the smaller of its balance now and at the
 * previous round, so buying right before a payout and selling right after earns nothing.
 */
export function shareOut(lamports: bigint, now: Holder[], previous: Map<string, bigint>) {
  const weights = now
    .map((item) => ({ owner: item.owner, amount: item.amount < (previous.get(item.owner) ?? 0n) ? item.amount : previous.get(item.owner) ?? 0n }))
    .filter((item) => item.amount >= MIN_HOLDING);
  const total = weights.reduce((sum, item) => sum + item.amount, 0n);
  if (total === 0n) return [];
  return weights.map((item) => ({ owner: item.owner, lamports: (lamports * item.amount) / total }));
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

/** SOL in the rewards wallet that belongs to no pool or holder: owner top-ups, used for setup. */
async function freeRewardsLamports() {
  const conn = connection();
  const [balance, rent] = await Promise.all([conn.getBalance(rewardsKeypair().publicKey), conn.getMinimumBalanceForRentExemption(0)]);
  const pooled = Object.values(listPools()).reduce((sum, pool) => sum + BigInt(pool.lamports), 0n);
  const owed = Object.values(listCredits()).reduce((sum, credit) => sum + BigInt(credit.lamports), 0n);
  return BigInt(balance) - pooled - owed - BigInt(rent);
}

/** Records splits made at launch, and moves coins launched before the split existed. */
async function ensureSplits() {
  for (const token of listTokens()) {
    if (token.split) continue;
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

const snapshots = new Map<string, Map<string, bigint>>();

async function shareAllPools() {
  const rewards = rewardsKeypair().publicKey.toBase58();
  for (const token of listTokens()) {
    if (!token.split) continue;
    try {
      const now = await eligibleHolders(token, rewards);
      const previous = snapshots.get(token.mint);
      snapshots.set(token.mint, new Map(now.map((item) => [item.owner, item.amount])));
      const pool = BigInt(listPools()[token.mint]?.lamports ?? "0");
      if (!previous || pool <= 0n) continue;
      const shares = shareOut(pool, now, previous);
      if (shares.length) creditHolders(token.mint, shares);
    } catch (error) {
      console.error("share failed", token.mint, error instanceof Error ? error.message : error);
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
        adjustCredit(reward.winner, BigInt(reward.priceLamports));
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
        adjustCredit(reward.winner, BigInt(reward.priceLamports));
      } else if (!reward.orderId) {
        updateReward(reward.id, { orderId });
      }
    } catch (error) {
      console.error("reward settle failed", reward.id, error instanceof Error ? error.message : error);
    }
  }
}

function topMint(byMint: Record<string, string>) {
  return Object.entries(byMint).sort((a, b) => (BigInt(b[1]) > BigInt(a[1]) ? 1 : -1))[0]?.[0] ?? "";
}

/** Buys a card for every holder whose balance covers one, biggest balances first. */
async function buyCards() {
  if (!bitrefillConfigured()) return;
  const conn = connection();
  const rewards = rewardsKeypair();
  const [cards, solUsd] = await Promise.all([denominations(), solPriceUsd()]);
  if (!cards.length || !solUsd) return;
  const usd = (lamports: bigint) => (Number(lamports) / 1e9) * solUsd;

  const ready = Object.entries(listCredits())
    .map(([wallet, credit]) => ({ wallet, lamports: BigInt(credit.lamports), byMint: credit.byMint }))
    .filter((item) => usd(item.lamports) >= cards[0].value * CARD_PRICE_BUFFER)
    .sort((a, b) => (b.lamports > a.lamports ? 1 : -1))
    .slice(0, CARDS_PER_ROUND);

  for (const holder of ready) {
    const card = [...cards].reverse().find((item) => item.value * CARD_PRICE_BUFFER <= usd(holder.lamports));
    if (!card) continue;
    try {
      const invoice = await createSolInvoice(card, rewards.publicKey.toBase58());
      const cost = invoice.lamports + PAYMENT_FEE_LAMPORTS;
      const [balance, rent] = await Promise.all([conn.getBalance(rewards.publicKey), conn.getMinimumBalanceForRentExemption(0)]);
      if (cost > holder.lamports || BigInt(balance) - cost < BigInt(rent)) continue;

      const paymentSignature = await sendServerTransaction(rewards, [
        SystemProgram.transfer({ fromPubkey: rewards.publicKey, toPubkey: new PublicKey(invoice.address), lamports: invoice.lamports }),
      ]);
      adjustCredit(holder.wallet, -cost);
      const mint = topMint(holder.byMint);
      addReward({
        mint,
        symbol: getToken(mint)?.symbol ?? "",
        winner: holder.wallet,
        product: giftCardProduct(),
        valueUsd: card.value,
        invoiceId: invoice.id,
        orderId: invoice.orderId,
        priceLamports: cost.toString(),
        paymentSignature,
        status: "pending",
        secret: null,
        error: null,
        deliveredAt: null,
        revealedAt: null,
      });
    } catch (error) {
      console.error("card purchase failed", holder.wallet, error instanceof Error ? error.message : error);
    }
  }
}

async function cardThresholdUsd() {
  if (!bitrefillConfigured()) return SMALLEST_CARD_USD * CARD_PRICE_BUFFER;
  const cards = await denominations().catch(() => []);
  return (cards[0]?.value ?? SMALLEST_CARD_USD) * CARD_PRICE_BUFFER;
}

/** Public view for the rewards page: pools per coin and recent cards (never the codes). */
export async function rewardsOverview() {
  const [solUsd, threshold] = await Promise.all([solPriceUsd().catch(() => 0), cardThresholdUsd()]);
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
    .sort((a, b) => b.totalUsd - a.totalUsd);
  const cards = listRewards()
    .slice(0, 40)
    .map((reward) => ({
      id: reward.id,
      mint: reward.mint,
      symbol: reward.symbol,
      winner: reward.winner,
      valueUsd: reward.valueUsd,
      status: reward.status,
      createdAt: reward.createdAt,
    }));
  const credits = Object.values(listCredits());
  return {
    coins,
    cards,
    earningHolders: credits.filter((credit) => BigInt(credit.lamports) > 0n).length,
    cardThresholdUsd: threshold,
    minHolding: MIN_HOLDING_TOKENS,
    roundMinutes: ROUND_MINUTES,
    product: giftCardProduct(),
    live: bitrefillConfigured(),
    lastRunAt: rewardsStatus().lastRunAt,
  };
}

/** A wallet's balance toward its next card. Public: it's derived from public holdings. */
export async function walletRewards(wallet: string) {
  const [solUsd, threshold] = await Promise.all([solPriceUsd().catch(() => 0), cardThresholdUsd()]);
  const credit = getCredit(wallet);
  const usd = (lamports: string) => (Number(lamports) / 1e9) * solUsd;
  return {
    balanceUsd: usd(credit?.lamports ?? "0"),
    earnedUsd: usd(credit?.earnedLamports ?? "0"),
    cardThresholdUsd: threshold,
    coins: Object.entries(credit?.byMint ?? {})
      .map(([mint, lamports]) => ({ mint, symbol: getToken(mint)?.symbol ?? "", earnedUsd: usd(lamports) }))
      .sort((a, b) => b.earnedUsd - a.earnedUsd),
  };
}

let running = false;

export async function runRewardsRound() {
  if (running) return;
  running = true;
  try {
    await recoverPendingLaunches();
    await ensureLaunchTable(await freeRewardsLamports()).catch((error) =>
      console.error("launch table setup failed", error instanceof Error ? error.message : error),
    );
    await ensureSplits();
    await distributeAll();
    await shareAllPools();
    await settleRewards();
    await buyCards();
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
