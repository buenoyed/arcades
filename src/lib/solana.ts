import { Connection, PublicKey, type VersionedTransaction } from "@solana/web3.js";
import { OnlinePumpSdk } from "@pump-fun/pump-sdk";
import { rpcUrl } from "@/lib/env";

const globalSolana = globalThis as unknown as {
  __arcadesConnection?: Connection;
  __arcadesPump?: OnlinePumpSdk;
  __arcadesSolPrice?: { usd: number; at: number };
};

/** Requests per second the RPC plan allows; everything server-side shares this budget. */
const RPC_RPS = Math.max(1, Number(process.env.RPC_RPS) || 8);
const RPC_CONCURRENCY = 4;

const limiter = globalThis as unknown as { __arcadesRpc?: { queue: Array<() => void>; active: number; next: number } };

function slot() {
  const state = (limiter.__arcadesRpc ??= { queue: [], active: 0, next: 0 });
  return new Promise<() => void>((resolve) => {
    const start = () => {
      state.active += 1;
      const wait = Math.max(0, state.next - Date.now());
      state.next = Math.max(Date.now(), state.next) + 1000 / RPC_RPS;
      setTimeout(() => resolve(release), wait);
    };
    const release = () => {
      state.active -= 1;
      state.queue.shift()?.();
    };
    if (state.active < RPC_CONCURRENCY) start();
    else state.queue.push(start);
  });
}

/** fetch for the RPC: rate limited, and retries 429s quietly with backoff. */
export async function rpcFetch(input: RequestInfo | URL, init?: RequestInit) {
  for (let attempt = 0; ; attempt += 1) {
    const release = await slot();
    let res: Response;
    try {
      res = await fetch(input, init);
    } finally {
      release();
    }
    if (res.status !== 429 || attempt >= 5) return res;
    const retryAfter = Number(res.headers.get("retry-after")) * 1000;
    await new Promise((resolve) => setTimeout(resolve, retryAfter || 500 * 2 ** attempt));
  }
}

export function connection() {
  if (!globalSolana.__arcadesConnection) {
    globalSolana.__arcadesConnection = new Connection(rpcUrl(), {
      commitment: "confirmed",
      disableRetryOnRateLimit: true,
      fetch: rpcFetch as typeof fetch,
    });
  }
  return globalSolana.__arcadesConnection;
}

/**
 * Sends a signed transaction and re-sends it every couple of seconds until it lands, since
 * busy leaders drop transactions. Polls for confirmation instead of opening a websocket
 * (which the RPC rate limits too).
 */
export async function sendAndConfirm(tx: VersionedTransaction, lastValidBlockHeight: number) {
  const conn = connection();
  const raw = tx.serialize();
  const signature = await conn.sendRawTransaction(raw, { maxRetries: 0 });
  for (let i = 0; i < 45; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const { value } = await conn.getSignatureStatuses([signature]);
    const status = value[0];
    if (status?.err) throw new Error(`Transaction failed: ${JSON.stringify(status.err)}`);
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return signature;
    if (i % 5 === 4 && (await conn.getBlockHeight("confirmed")) > lastValidBlockHeight) break;
    await conn.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => null);
  }
  const { value } = await conn.getSignatureStatuses([signature], { searchTransactionHistory: true });
  if (value[0] && !value[0].err) return signature;
  throw new Error("Transaction expired before it confirmed. Try again.");
}

export function pump() {
  if (!globalSolana.__arcadesPump) {
    globalSolana.__arcadesPump = new OnlinePumpSdk(connection());
  }
  return globalSolana.__arcadesPump;
}

export function toPublicKey(value: string) {
  try {
    const key = new PublicKey(value);
    return PublicKey.isOnCurve(key.toBytes()) ? key : null;
  } catch {
    return null;
  }
}

export function isAddress(value: string) {
  try {
    new PublicKey(value);
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
  } catch {
    return false;
  }
}

const SOL_MINT = "So11111111111111111111111111111111111111112";

export async function solPriceUsd() {
  const cached = globalSolana.__arcadesSolPrice;
  if (cached && Date.now() - cached.at < 60_000) return cached.usd;
  let usd = cached?.usd ?? 0;
  try {
    const res = await fetch(`https://lite-api.jup.ag/price/v3?ids=${SOL_MINT}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const data = (await res.json()) as Record<string, { usdPrice?: number }>;
    if (data[SOL_MINT]?.usdPrice) usd = data[SOL_MINT].usdPrice;
  } catch {
    try {
      const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd", {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      const data = (await res.json()) as { solana?: { usd?: number } };
      if (data.solana?.usd) usd = data.solana.usd;
    } catch {}
  }
  globalSolana.__arcadesSolPrice = { usd, at: Date.now() };
  return usd;
}

export const LAMPORTS = 1_000_000_000;
