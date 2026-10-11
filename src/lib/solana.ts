import { Connection, PublicKey } from "@solana/web3.js";
import { OnlinePumpSdk } from "@pump-fun/pump-sdk";
import { rpcUrl } from "@/lib/env";

const globalSolana = globalThis as unknown as {
  __arcadesConnection?: Connection;
  __arcadesPump?: OnlinePumpSdk;
  __arcadesSolPrice?: { usd: number; at: number };
};

export function connection() {
  if (!globalSolana.__arcadesConnection) {
    globalSolana.__arcadesConnection = new Connection(rpcUrl(), "confirmed");
  }
  return globalSolana.__arcadesConnection;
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
