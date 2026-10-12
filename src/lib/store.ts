import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from "fs";
import { dirname, resolve } from "path";
import { randomUUID } from "crypto";

export type CreatorRecord = {
  key: string;
  provider: string;
  providerId: string;
  handle: string;
  displayName: string | null;
  avatar: string | null;
  url: string;
  subtitle: string | null;
  walletAddress: string;
  verified: boolean;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TokenRecord = {
  mint: string;
  name: string;
  symbol: string;
  description: string;
  image: string | null;
  metadataUri: string;
  creatorKey: string;
  creatorWallet: string;
  launcher: string;
  signature: string;
  twitter: string | null;
  telegram: string | null;
  website: string | null;
  createdAt: string;
  /** Set once the coin's locked 50/50 pump.fun fee split is live. */
  split?: { config: string; signature: string; at: string } | null;
  /** The launch transaction already sent the split's setup cost to the creator wallet. */
  splitPrefunded?: boolean;
};

export type PendingLaunch = Omit<TokenRecord, "signature" | "createdAt"> & {
  expiresAt: number;
};

export type ClaimRecord = {
  id: string;
  kind: "claim" | "withdraw";
  creatorKey: string;
  walletAddress: string;
  destination: string;
  lamports: string;
  signature: string;
  createdAt: string;
};

export type RewardPool = {
  /** Lamports received for this coin's holders and not yet spent on a gift card. */
  lamports: string;
  totalLamports: string;
  updatedAt: string;
};

/** A holder's pro-rata share of reward pools, waiting to become a gift card. */
export type HolderCredit = {
  lamports: string;
  earnedLamports: string;
  /** Lamports ever earned per coin. */
  byMint: Record<string, string>;
  updatedAt: string;
};

export type RewardRecord = {
  id: string;
  /** The coin that earned this wallet the most toward the card. */
  mint: string;
  symbol: string;
  winner: string;
  product: string;
  valueUsd: number;
  invoiceId: string;
  orderId: string | null;
  priceLamports: string;
  paymentSignature: string;
  status: "pending" | "delivered" | "failed";
  /** Encrypted JSON of { code, pin, link, instructions }. */
  secret: string | null;
  error: string | null;
  createdAt: string;
  deliveredAt: string | null;
  revealedAt: string | null;
};

export type RewardsStatus = { lastRunAt: string | null; lastError: string | null };

type Data = {
  creators: Record<string, CreatorRecord>;
  tokens: TokenRecord[];
  pending: Record<string, PendingLaunch>;
  claims: ClaimRecord[];
  pools: Record<string, RewardPool>;
  rewards: RewardRecord[];
  rewardsStatus: RewardsStatus;
  credits: Record<string, HolderCredit>;
  launchTable: string | null;
};

const EMPTY: Data = {
  creators: {},
  tokens: [],
  pending: {},
  claims: [],
  pools: {},
  rewards: [],
  rewardsStatus: { lastRunAt: null, lastError: null },
  credits: {},
  launchTable: null,
};

function dataPath() {
  return resolve(process.env.DATA_FILE || "data/arcades.json");
}

const globalStore = globalThis as unknown as { __arcadesData?: Data };

function load(): Data {
  if (globalStore.__arcadesData) return globalStore.__arcadesData;
  const path = dataPath();
  let data: Data = structuredClone(EMPTY);
  if (existsSync(path)) {
    try {
      data = { ...structuredClone(EMPTY), ...(JSON.parse(readFileSync(path, "utf8")) as Partial<Data>) };
    } catch {
      throw new Error(`Could not read ${path}`);
    }
  }
  globalStore.__arcadesData = data;
  return data;
}

function save() {
  const data = load();
  const path = dataPath();
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  const fd = openSync(tmp, "w");
  try {
    writeSync(fd, JSON.stringify(data, null, 2));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, path);
}

export function getCreator(key: string) {
  return load().creators[key] ?? null;
}

export function getCreatorByWallet(walletAddress: string) {
  return Object.values(load().creators).find((item) => item.walletAddress === walletAddress) ?? null;
}

export function upsertCreator(
  input: Omit<CreatorRecord, "createdAt" | "updatedAt" | "verified" | "verifiedAt"> & { verified?: boolean },
) {
  const data = load();
  const now = new Date().toISOString();
  const existing = data.creators[input.key];
  const verified = Boolean(existing?.verified || input.verified);
  const record: CreatorRecord = {
    ...existing,
    ...input,
    walletAddress: existing?.walletAddress || input.walletAddress,
    verified,
    verifiedAt: existing?.verifiedAt ?? (input.verified ? now : null),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  data.creators[input.key] = record;
  save();
  return record;
}

export function listCreators() {
  return Object.values(load().creators);
}

export function savePending(launch: PendingLaunch) {
  const data = load();
  const now = Date.now();
  for (const [mint, item] of Object.entries(data.pending)) {
    if (item.expiresAt < now) delete data.pending[mint];
  }
  data.pending[launch.mint] = launch;
  save();
}

export function takePending(mint: string) {
  const data = load();
  const item = data.pending[mint];
  if (!item) return null;
  delete data.pending[mint];
  save();
  return item;
}

export function getPending(mint: string) {
  return load().pending[mint] ?? null;
}

export function listPending() {
  return Object.values(load().pending);
}

export function addToken(token: TokenRecord) {
  const data = load();
  if (data.tokens.some((item) => item.mint === token.mint)) return token;
  data.tokens.unshift(token);
  save();
  return token;
}

export function getToken(mint: string) {
  return load().tokens.find((item) => item.mint === mint) ?? null;
}

export function listTokens() {
  return load().tokens;
}

export function tokensForCreator(key: string) {
  return load().tokens.filter((item) => item.creatorKey === key);
}

export function addClaim(input: Omit<ClaimRecord, "id" | "createdAt">) {
  const data = load();
  if (data.claims.some((item) => item.signature === input.signature)) return null;
  const record: ClaimRecord = { ...input, id: randomUUID(), createdAt: new Date().toISOString() };
  data.claims.unshift(record);
  save();
  return record;
}

export function claimsForCreator(key: string) {
  return load().claims.filter((item) => item.creatorKey === key);
}

export function updateToken(mint: string, patch: Partial<TokenRecord>) {
  const token = load().tokens.find((item) => item.mint === mint);
  if (!token) return null;
  Object.assign(token, patch);
  save();
  return token;
}

export function getPool(mint: string) {
  return load().pools[mint] ?? null;
}

export function listPools() {
  return load().pools;
}

/** Adds (or, with a negative amount, removes) lamports from a coin's reward pool. */
export function adjustPool(mint: string, lamports: bigint) {
  const data = load();
  const pool = data.pools[mint] ?? { lamports: "0", totalLamports: "0", updatedAt: "" };
  const next = BigInt(pool.lamports) + lamports;
  data.pools[mint] = {
    lamports: (next < 0n ? 0n : next).toString(),
    totalLamports: (BigInt(pool.totalLamports) + (lamports > 0n ? lamports : 0n)).toString(),
    updatedAt: new Date().toISOString(),
  };
  save();
  return data.pools[mint];
}

export function addReward(input: Omit<RewardRecord, "id" | "createdAt">) {
  const data = load();
  const record: RewardRecord = { ...input, id: randomUUID(), createdAt: new Date().toISOString() };
  data.rewards.unshift(record);
  save();
  return record;
}

export function updateReward(id: string, patch: Partial<RewardRecord>) {
  const reward = load().rewards.find((item) => item.id === id);
  if (!reward) return null;
  Object.assign(reward, patch);
  save();
  return reward;
}

export function listRewards() {
  return load().rewards;
}

export function rewardsForWallet(wallet: string) {
  return load().rewards.filter((item) => item.winner === wallet);
}

export function rewardsStatus() {
  return load().rewardsStatus;
}

export function setRewardsStatus(patch: Partial<RewardsStatus>) {
  const data = load();
  data.rewardsStatus = { ...data.rewardsStatus, ...patch };
  save();
}

export function getCredit(wallet: string) {
  return load().credits[wallet] ?? null;
}

export function listCredits() {
  return load().credits;
}

/** Moves lamports out of a coin's pool into holders' credits in one write. */
export function creditHolders(mint: string, allocations: Array<{ owner: string; lamports: bigint }>) {
  const data = load();
  const now = new Date().toISOString();
  let total = 0n;
  for (const { owner, lamports } of allocations) {
    if (lamports <= 0n) continue;
    const credit = data.credits[owner] ?? { lamports: "0", earnedLamports: "0", byMint: {}, updatedAt: now };
    credit.lamports = (BigInt(credit.lamports) + lamports).toString();
    credit.earnedLamports = (BigInt(credit.earnedLamports) + lamports).toString();
    credit.byMint[mint] = (BigInt(credit.byMint[mint] ?? "0") + lamports).toString();
    credit.updatedAt = now;
    data.credits[owner] = credit;
    total += lamports;
  }
  const pool = data.pools[mint];
  if (pool) {
    const left = BigInt(pool.lamports) - total;
    pool.lamports = (left < 0n ? 0n : left).toString();
    pool.updatedAt = now;
  }
  save();
  return total;
}

/** Spends (negative) or refunds (positive) a holder's credit. */
export function adjustCredit(wallet: string, lamports: bigint) {
  const data = load();
  const credit = data.credits[wallet] ?? { lamports: "0", earnedLamports: "0", byMint: {}, updatedAt: "" };
  const next = BigInt(credit.lamports) + lamports;
  credit.lamports = (next < 0n ? 0n : next).toString();
  credit.updatedAt = new Date().toISOString();
  data.credits[wallet] = credit;
  save();
  return credit;
}

export function getLaunchTable() {
  return load().launchTable;
}

export function setLaunchTable(address: string) {
  const data = load();
  data.launchTable = address;
  save();
}
