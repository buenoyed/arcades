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

type Data = {
  creators: Record<string, CreatorRecord>;
  tokens: TokenRecord[];
  pending: Record<string, PendingLaunch>;
  claims: ClaimRecord[];
};

const EMPTY: Data = { creators: {}, tokens: [], pending: {}, claims: [] };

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
