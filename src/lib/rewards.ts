import { createHash } from "crypto";
import { type Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import {
  CARD_VALUE_USD,
  cardOrderStatus,
  cardProduct,
  createCardOrder,
  cryptorefillsConfigured,
  validateCard,
} from "@/lib/cryptorefills";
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
/** Room for Cryptorefills' small markup and SOL price movement; the exact price is checked before paying. */
const CARD_PRICE_BUFFER = 1.05;
/** Network fee for paying a Cryptorefills order. */
const PAYMENT_FEE_LAMPORTS = 20_000n;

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
 * Older coins outside Steam, Roblox and Fortnite pass that half on to their creator instead.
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
    if (reward.status !== "pending" || reward.provider !== "cryptorefills") continue;
    try {
      const order = await cardOrderStatus(reward.invoiceId);
      if (order.redemption) {
        updateReward(reward.id, {
          status: "delivered",
          secret: encryptSecret(JSON.stringify(order.redemption)),
          deliveredAt: new Date().toISOString(),
          error: null,
        });
      } else if (order.failed) {
        updateReward(reward.id, { status: "failed", error: `Cryptorefills order ${order.state}` });
      } else if (order.state && order.state !== reward.error) {
        updateReward(reward.id, { error: order.state });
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
/** Orders paid but not yet delivered, across all coins. More than this means something is stuck. */
const MAX_IN_FLIGHT = 25;
/** Every coin that can cover a card gets one each round, up to this many. */
const MAX_CARDS_PER_ROUND = 20;

const inFlight = () => listRewards().filter((reward) => reward.status === "pending" && reward.provider === "cryptorefills");

/** Why no card can be bought this round, or null. Each coin still waits for its own last card to arrive. */
export function buyingPausedReason() {
  if (!cryptorefillsConfigured()) return "Set CRYPTOREFILLS_EMAIL to start buying cards.";
  const now = Date.now();
  const pending = inFlight();
  if (pending.length >= MAX_IN_FLIGHT) return `${pending.length} cards are still being delivered. Waiting for them first.`;
  const last = listRewards().find((reward) => reward.provider === "cryptorefills");
  if (last?.status === "failed") {
    const retryAt = Date.parse(last.createdAt) + RETRY_AFTER_FAILURE_MS;
    if (now < retryAt) return `Cryptorefills failed the last order (${last.error ?? "no reason"}). Trying again in ${Math.ceil((retryAt - now) / 60_000)} min.`;
  }
  return null;
}

type Candidate = {
  token: TokenRecord;
  kind: CardKind;
  list: Ticket[];
  total: bigint;
  wallet: Keypair;
  available: bigint;
  lastCardAt: number;
};

/** Refreshes every coin's tickets, then buys one card for each coin that can cover it, longest-waiting first. */
async function drawAll(): Promise<string | undefined> {
  const conn = connection();
  const live = cryptorefillsConfigured();
  const solUsd = live ? await solPriceUsd() : 0;
  const paused = buyingPausedReason();
  const busy = new Set(inFlight().map((reward) => reward.mint));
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
      if (!live || !solUsd || !list.length || paused || busy.has(token.mint)) continue;

      const wallet = coinRewardsKeypair(token.mint);
      const available = BigInt(await conn.getBalance(wallet.publicKey, "confirmed")) - COIN_WALLET_RESERVE_LAMPORTS;
      if ((Number(available) / 1e9) * solUsd < CARD_VALUE_USD * CARD_PRICE_BUFFER) continue;
      const lastCardAt = coinRewards[0] ? Date.parse(coinRewards[0].createdAt) : 0;
      candidates.push({ token, kind, list, total, wallet, available, lastCardAt });
    } catch (error) {
      console.error("reward tickets failed", token.mint, error instanceof Error ? error.message : error);
    }
  }

  candidates.sort((a, b) => a.lastCardAt - b.lastCardAt || Number(b.available - a.available));
  const errors: string[] = [];
  for (const candidate of candidates.slice(0, MAX_CARDS_PER_ROUND)) {
    const error = await buyCard(candidate);
    if (error) errors.push(error);
  }
  return errors.length ? errors.join(" · ") : undefined;
}

async function buyCard({ token, kind, list, total, wallet, available }: Candidate): Promise<string | undefined> {
  const conn = connection();
  try {
    const quote = await validateCard(kind);
    if (quote + PAYMENT_FEE_LAMPORTS > available) return;
    const order = await createCardOrder(kind);
    const cost = order.lamports + PAYMENT_FEE_LAMPORTS;
    if (cost > available) throw new Error(`Order ${order.id} costs more than the wallet holds; left unpaid`);

    const { blockhash } = await conn.getLatestBlockhash("finalized");
    const seed = `${blockhash}:${token.mint}:${order.id}`;
    const { winner } = drawWinner(list, seed);
    const paymentSignature = await sendServerTransaction(wallet, [
      SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: new PublicKey(order.address), lamports: order.lamports }),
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
      provider: "cryptorefills",
      product: cardProduct(kind),
      valueUsd: CARD_VALUE_USD,
      invoiceId: order.id,
      orderId: order.id,
      priceLamports: cost.toString(),
      paymentSignature,
      status: "pending",
      secret: null,
      error: null,
      deliveredAt: null,
      revealedAt: null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("reward draw failed", token.mint, message);
    return `${token.symbol}: ${message}`;
  }
}

/** What a coin's wallet needs before it can draw: one card plus room for price movement. */
export async function cardThresholdUsd(_kind: CardKind) {
  return CARD_VALUE_USD * CARD_PRICE_BUFFER;
}

/** Public view for the rewards page: prize money per coin and recent draws (never the codes). */
export async function rewardsOverview() {
  const [solUsd, steamThreshold, robloxThreshold, fortniteThreshold] = await Promise.all([
    solPriceUsd().catch(() => 0),
    cardThresholdUsd("steam"),
    cardThresholdUsd("roblox"),
    cardThresholdUsd("fortnite"),
  ]);
  const thresholds: Record<CardKind, number> = { steam: steamThreshold, roblox: robloxThreshold, fortnite: fortniteThreshold };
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
    live: cryptorefillsConfigured(),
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
    const drawError = await drawAll();
    setRewardsStatus({ lastRunAt: new Date().toISOString(), lastError: drawError ?? null });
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
