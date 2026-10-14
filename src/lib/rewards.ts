import { createHash } from "crypto";
import { type Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import {
  bitrefillConfigured,
  createSolInvoice,
  denominations,
  giftCardProduct,
  invoiceStatus,
  orderRedemption,
  type Denomination,
} from "@/lib/bitrefill";
import { cardForCreatorKey, type CardKind } from "@/lib/cards";
import { encryptSecret } from "@/lib/crypto";
import { MIN_HOLDING_TOKENS, REWARDS_ROUND_MINUTES as ROUND_MINUTES, rpcUrl } from "@/lib/env";
import { ensureLaunchTable, verifyLaunched } from "@/lib/launch";
import { connection, rpcFetch, solPriceUsd } from "@/lib/solana";
import {
  COIN_WALLET_RESERVE_LAMPORTS,
  COIN_WALLET_SEED_LAMPORTS,
  SPLIT_SETUP_LAMPORTS,
  coinRewardsKeypair,
  distributeSplit,
  existingCoinRewardsAddress,
  forwardToCreator,
  platformKeypair,
  sendServerTransaction,
  setupSplit,
} from "@/lib/split";
import {
  addReward,
  addToken,
  getToken,
  listPending,
  listPools,
  listRewards,
  listTokens,
  recordPool,
  rewardsStatus,
  setRewardsStatus,
  takePending,
  updateReward,
  visibleTokens,
  type TokenRecord,
} from "@/lib/store";

const TOKEN_DECIMALS = 6;
const TOKEN_UNIT = 10n ** BigInt(TOKEN_DECIMALS);
const MIN_HOLDING = BigInt(MIN_HOLDING_TOKENS) * TOKEN_UNIT;
/** Skip payouts smaller than this; they would mostly pay network fees. */
const MIN_DISTRIBUTE_LAMPORTS = 2_000_000;
/** Bitrefill's markup plus SOL price movement between quote and payment. */
const CARD_PRICE_BUFFER = 1.15;
/** Network fee for paying a Bitrefill invoice. */
const PAYMENT_FEE_LAMPORTS = 20_000n;
const SMALLEST_CARD_USD = 5;

type Holder = { owner: string; amount: bigint };
type Ticket = { owner: string; held: bigint; weight: bigint };

/** Every wallet holding the coin, merged by owner (Helius DAS). */
async function holders(mint: string): Promise<Holder[]> {
  const byOwner = new Map<string, bigint>();
  for (let page = 1; page <= 20; page += 1) {
    const res = await rpcFetch(rpcUrl(), {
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
async function eligibleHolders(token: TokenRecord) {
  const excluded = new Set([token.creatorWallet, existingCoinRewardsAddress(token.mint)]);
  return (await holders(token.mint)).filter((item) => {
    if (item.amount < MIN_HOLDING || excluded.has(item.owner)) return false;
    try {
      return PublicKey.isOnCurve(new PublicKey(item.owner).toBytes());
    } catch {
      return false;
    }
  });
}

function isqrt(value: bigint) {
  if (value < 2n) return value;
  let x = value;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + value / x) / 2n;
  }
  return x;
}

/**
 * Draw tickets. A wallet counts with the smaller of its balance now and last round (so
 * buying right before a draw does nothing), and its odds grow with the square root of
 * that: 4x the tokens is 2x the odds. Last round's winner sits this one out.
 */
export function tickets(now: Holder[], previous: Map<string, bigint>, lastWinner: string | null) {
  const list: Ticket[] = [];
  for (const item of now) {
    const before = previous.get(item.owner) ?? 0n;
    const held = item.amount < before ? item.amount : before;
    if (held < MIN_HOLDING) continue;
    list.push({ owner: item.owner, held, weight: isqrt(held / TOKEN_UNIT) });
  }
  const filtered = list.length > 1 && lastWinner ? list.filter((item) => item.owner !== lastWinner) : list;
  return filtered.sort((a, b) => (a.owner < b.owner ? -1 : 1));
}

/** Weighted random pick. The seed is public so anyone can re-run the draw. */
export function drawWinner(list: Ticket[], seed: string) {
  const total = list.reduce((sum, item) => sum + item.weight, 0n);
  let point = BigInt(`0x${createHash("sha256").update(seed).digest("hex")}`) % total;
  for (const item of list) {
    if (point < item.weight) return { winner: item, total };
    point -= item.weight;
  }
  return { winner: list[list.length - 1], total };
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

/** SOL in the platform wallet above rent: owner top-ups, used to move older coins over. */
async function platformLamports() {
  const conn = connection();
  const [balance, rent] = await Promise.all([conn.getBalance(platformKeypair().publicKey), conn.getMinimumBalanceForRentExemption(0)]);
  return BigInt(balance) - BigInt(rent);
}

async function ensureSplits() {
  for (const token of listTokens()) {
    if (token.split || !cardForCreatorKey(token.creatorKey)) continue;
    const needed = BigInt(SPLIT_SETUP_LAMPORTS + COIN_WALLET_SEED_LAMPORTS) + 50_000n;
    if (!token.splitPrefunded && (await platformLamports()) < needed) continue;
    await setupSplit(token).catch((error) => console.error("split setup failed", token.mint, error instanceof Error ? error.message : error));
  }
}

/**
 * Pays out each coin's split into its own rewards wallet and records the prize money there.
 * Older coins outside Steam and Roblox pass that half on to their creator instead.
 */
async function distributeAll() {
  const conn = connection();
  for (const token of listTokens()) {
    if (!token.split) continue;
    try {
      const received = await distributeSplit(token.mint, MIN_DISTRIBUTE_LAMPORTS);
      if (!cardForCreatorKey(token.creatorKey)) {
        await forwardToCreator(token, MIN_DISTRIBUTE_LAMPORTS);
        continue;
      }
      const balance = BigInt(await conn.getBalance(coinRewardsKeypair(token.mint).publicKey, "confirmed"));
      recordPool(token.mint, balance - COIN_WALLET_RESERVE_LAMPORTS, received);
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
      // Bitrefill refunds failed orders to the coin's rewards wallet, so the prize money returns on its own.
      if (["denied", "blocked", "payment_error", "expired", "cancelled", "all_error"].includes(invoice.status)) {
        updateReward(reward.id, { status: "failed", orderId, error: `Bitrefill invoice ${invoice.status}` });
        continue;
      }
      if (!orderId) continue;
      const order = await orderRedemption(orderId);
      const redeemable = order.redemption && (order.redemption.code || order.redemption.pin || order.redemption.link);
      if (redeemable) {
        updateReward(reward.id, {
          status: "delivered",
          orderId,
          secret: encryptSecret(JSON.stringify(order.redemption)),
          deliveredAt: new Date().toISOString(),
          error: null,
        });
      } else if (["failed", "refunded", "permanent_failure"].includes(order.status)) {
        updateReward(reward.id, { status: "failed", orderId, error: `Bitrefill order ${order.status}` });
      } else if (!reward.orderId) {
        updateReward(reward.id, { orderId });
      }
    } catch (error) {
      console.error("reward settle failed", reward.id, error instanceof Error ? error.message : error);
    }
  }
}

const snapshots = new Map<string, Map<string, bigint>>();
/** The latest draw tickets per coin, for showing holders their odds. */
const currentTickets = new Map<string, { list: Ticket[]; total: bigint }>();

const RETRY_AFTER_FAILURE_MS = 3600_000;
const DAY_MS = 24 * 3600_000;

/** Bitrefill allows 15 gift cards a day on a basic account and 25 once verified. Stay under it with room to spare. */
function dailyCardLimit() {
  const value = Number(process.env.BITREFILL_DAILY_CARDS);
  return Number.isInteger(value) && value > 0 ? value : 12;
}

/**
 * One card in flight at a time, spread evenly across the day so the Bitrefill daily card limit is never hit.
 * After Bitrefill fails an order, the next attempt waits an hour and buys only the cheapest card.
 */
export function buyingState(): { waiting: string | null; testOnly: boolean } {
  const rewards = listRewards();
  if (rewards.some((reward) => reward.status === "pending")) return { waiting: "Waiting for the last card to be delivered.", testOnly: false };
  const now = Date.now();
  const limit = dailyCardLimit();
  const today = rewards.filter((reward) => now - Date.parse(reward.createdAt) < DAY_MS);
  const at = (ms: number) => `${Math.ceil((ms - now) / 60_000)} min`;
  if (today.length >= limit) {
    const times = today.map((reward) => Date.parse(reward.createdAt)).sort((a, b) => a - b);
    const freesUp = times[today.length - limit] + DAY_MS;
    return { waiting: `Daily Bitrefill limit used (${today.length}/${limit} cards in 24h). Next card in ${at(freesUp)}.`, testOnly: false };
  }
  const last = rewards[0];
  if (!last) return { waiting: null, testOnly: false };
  const lastAt = Date.parse(last.createdAt);
  if (last.status === "failed") {
    if (now < lastAt + RETRY_AFTER_FAILURE_MS) {
      return { waiting: `Bitrefill failed the last order (${last.error ?? "no reason"}). Trying a small test card in ${at(lastAt + RETRY_AFTER_FAILURE_MS)}.`, testOnly: true };
    }
    return { waiting: null, testOnly: true };
  }
  const gap = DAY_MS / limit;
  if (now < lastAt + gap) return { waiting: `Spacing cards out to stay under Bitrefill's daily limit. Next card in ${at(lastAt + gap)}.`, testOnly: false };
  return { waiting: null, testOnly: false };
}

export function buyingPausedReason() {
  const state = buyingState();
  return state.waiting ?? (state.testOnly ? "Next order is a small test card because Bitrefill failed the last one." : null);
}

type Candidate = {
  token: TokenRecord;
  kind: CardKind;
  list: Ticket[];
  total: bigint;
  wallet: Keypair;
  available: bigint;
  card: Denomination;
  lastCardAt: number;
};

/** Refreshes every coin's tickets, then buys at most one card per round, for the coin that has waited longest. */
async function drawAll() {
  const conn = connection();
  const live = bitrefillConfigured();
  const solUsd = live ? await solPriceUsd() : 0;
  const state = buyingState();
  const menus = new Map<CardKind, Denomination[]>();
  const menu = async (kind: CardKind) => {
    if (!menus.has(kind)) menus.set(kind, await denominations(kind));
    return menus.get(kind)!;
  };
  const candidates: Candidate[] = [];

  for (const token of listTokens()) {
    const kind = cardForCreatorKey(token.creatorKey);
    if (!token.split || !kind) continue;
    try {
      const now = await eligibleHolders(token);
      const previous = snapshots.get(token.mint);
      snapshots.set(token.mint, new Map(now.map((item) => [item.owner, item.amount])));
      if (!previous) continue;
      const coinRewards = listRewards().filter((reward) => reward.mint === token.mint && reward.status !== "failed");
      const list = tickets(now, previous, coinRewards[0]?.winner ?? null);
      const total = list.reduce((sum, item) => sum + item.weight, 0n);
      currentTickets.set(token.mint, { list, total });
      if (!live || !solUsd || !list.length || state.waiting) continue;
      const cards = await menu(kind);
      if (!cards.length) continue;

      const wallet = coinRewardsKeypair(token.mint);
      const available = BigInt(await conn.getBalance(wallet.publicKey, "confirmed")) - COIN_WALLET_RESERVE_LAMPORTS;
      const availableUsd = (Number(available) / 1e9) * solUsd;
      const affordable = cards.filter((item) => item.value * CARD_PRICE_BUFFER <= availableUsd);
      const card = state.testOnly ? affordable[0] : affordable[affordable.length - 1];
      if (!card) continue;
      const lastCardAt = coinRewards[0] ? Date.parse(coinRewards[0].createdAt) : 0;
      candidates.push({ token, kind, list, total, wallet, available, card, lastCardAt });
    } catch (error) {
      console.error("reward tickets failed", token.mint, error instanceof Error ? error.message : error);
    }
  }

  candidates.sort((a, b) => a.lastCardAt - b.lastCardAt || Number(b.available - a.available));
  const pick = candidates[0];
  if (!pick) return;
  const { token, kind, list, total, wallet, available, card } = pick;
  try {
    const invoice = await createSolInvoice(kind, card, wallet.publicKey.toBase58());
    const cost = invoice.lamports + PAYMENT_FEE_LAMPORTS;
    if (cost > available) return;

    const { blockhash } = await conn.getLatestBlockhash("finalized");
    const seed = `${blockhash}:${token.mint}:${invoice.id}`;
    const { winner } = drawWinner(list, seed);
    const paymentSignature = await sendServerTransaction(wallet, [
      SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: new PublicKey(invoice.address), lamports: invoice.lamports }),
    ]);
    recordPool(token.mint, available - cost, 0n);
    addReward({
      mint: token.mint,
      symbol: token.symbol,
      winner: winner.owner,
      odds: Number((winner.weight * 10_000n) / total) / 100,
      eligibleHolders: list.length,
      seed,
      card: kind,
      product: giftCardProduct(kind),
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
    console.error("reward draw failed", token.mint, error instanceof Error ? error.message : error);
  }
}

/** The cheapest card of this kind plus Bitrefill's markup: what a coin's wallet needs before it draws. */
export async function cardThresholdUsd(kind: CardKind) {
  if (!bitrefillConfigured()) return SMALLEST_CARD_USD * CARD_PRICE_BUFFER;
  const cards = await denominations(kind).catch(() => []);
  return (cards[0]?.value ?? SMALLEST_CARD_USD) * CARD_PRICE_BUFFER;
}

/** Public view for the rewards page: prize money per coin and recent draws (never the codes). */
export async function rewardsOverview() {
  const [solUsd, steamThreshold, robloxThreshold] = await Promise.all([
    solPriceUsd().catch(() => 0),
    cardThresholdUsd("steam"),
    cardThresholdUsd("roblox"),
  ]);
  const thresholds: Record<CardKind, number> = { steam: steamThreshold, roblox: robloxThreshold };
  const pools = listPools();
  const usd = (lamports: string) => (Number(lamports) / 1e9) * solUsd;
  const coins = visibleTokens(listTokens())
    .flatMap((token) => {
      const card = cardForCreatorKey(token.creatorKey);
      if (!token.split || !card) return [];
      return [
        {
          mint: token.mint,
          name: token.name,
          symbol: token.symbol,
          image: token.image,
          card,
          thresholdUsd: thresholds[card],
          wallet: existingCoinRewardsAddress(token.mint),
          poolUsd: usd(pools[token.mint]?.lamports ?? "0"),
          totalUsd: usd(pools[token.mint]?.totalLamports ?? "0"),
          entrants: currentTickets.get(token.mint)?.list.length ?? null,
        },
      ];
    })
    .sort((a, b) => b.totalUsd - a.totalUsd);
  const draws = listRewards()
    .filter((reward) => reward.status === "delivered")
    .slice(0, 40)
    .map((reward) => ({
      id: reward.id,
      mint: reward.mint,
      symbol: reward.symbol,
      card: reward.card ?? "steam",
      winner: reward.winner,
      odds: reward.odds ?? null,
      eligibleHolders: reward.eligibleHolders ?? null,
      valueUsd: reward.valueUsd,
      status: reward.status,
      seed: reward.seed ?? null,
      createdAt: reward.createdAt,
    }));
  return {
    coins,
    draws,
    thresholds,
    minHolding: MIN_HOLDING_TOKENS,
    roundMinutes: ROUND_MINUTES,
    live: bitrefillConfigured(),
    lastRunAt: rewardsStatus().lastRunAt,
  };
}

/** A wallet's odds in each coin's next draw. Public: derived from public holdings. */
export function walletRewards(wallet: string) {
  const coins = [];
  for (const [mint, { list, total }] of currentTickets) {
    const ticket = list.find((item) => item.owner === wallet);
    if (!ticket || total === 0n) continue;
    const token = getToken(mint);
    coins.push({
      mint,
      symbol: token?.symbol ?? "",
      card: token ? cardForCreatorKey(token.creatorKey) : null,
      tokens: Number(ticket.held / TOKEN_UNIT),
      odds: Number((ticket.weight * 10_000n) / total) / 100,
      entrants: list.length,
    });
  }
  return {
    coins: coins.sort((a, b) => b.odds - a.odds),
    wins: listRewards().filter((reward) => reward.winner === wallet && reward.status === "delivered").length,
  };
}

let running = false;

export async function runRewardsRound() {
  if (running) return;
  running = true;
  try {
    await recoverPendingLaunches();
    await ensureLaunchTable(await platformLamports()).catch((error) =>
      console.error("launch table setup failed", error instanceof Error ? error.message : error),
    );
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
