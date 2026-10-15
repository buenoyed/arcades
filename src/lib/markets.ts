import { PUMP_SDK, bondingCurveMarketCap, bondingCurvePda } from "@pump-fun/pump-sdk";
import { getCreator, listTokens, visibleTokens, type CreatorRecord, type TokenRecord } from "@/lib/store";
import { isActiveProvider } from "@/lib/providers";
import { LAMPORTS, connection, pump, solPriceUsd } from "@/lib/solana";

export type MarketToken = TokenRecord & {
  creator: Pick<CreatorRecord, "key" | "provider" | "providerId" | "handle" | "displayName" | "avatar" | "url" | "verified"> | null;
  marketCapUsd: number | null;
  priceUsd: number | null;
  volume24hUsd: number | null;
  change24h: number | null;
  progress: number | null;
  graduated: boolean;
};

const marketCache = globalThis as unknown as { __arcadesMarkets?: { at: number; byMint: Map<string, Partial<MarketToken>> } };

type Dex = { baseToken?: { address?: string }; marketCap?: number; fdv?: number; priceUsd?: string; volume?: { h24?: number }; priceChange?: { h24?: number } };

async function dexscreener(mints: string[]) {
  const out = new Map<string, Dex>();
  for (let i = 0; i < mints.length; i += 30) {
    const chunk = mints.slice(i, i + 30);
    try {
      const res = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${chunk.join(",")}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) continue;
      const pairs = (await res.json()) as Dex[];
      for (const pair of pairs) {
        const mint = pair.baseToken?.address;
        if (!mint) continue;
        const prev = out.get(mint);
        if (!prev || (pair.volume?.h24 ?? 0) > (prev.volume?.h24 ?? 0)) out.set(mint, pair);
      }
    } catch {}
  }
  return out;
}

const globalCache = globalThis as unknown as { __arcadesPumpGlobal?: { at: number; value: Awaited<ReturnType<ReturnType<typeof pump>["fetchGlobal"]>> } };

async function pumpGlobal() {
  const hit = globalCache.__arcadesPumpGlobal;
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.value;
  const value = await pump().fetchGlobal().catch(() => null);
  if (value) globalCache.__arcadesPumpGlobal = { at: Date.now(), value };
  return value ?? hit?.value ?? null;
}

async function liveData(mints: string[]) {
  const result = new Map<string, Partial<MarketToken>>();
  if (!mints.length) return result;
  const [sol, global] = await Promise.all([solPriceUsd(), pumpGlobal()]);
  const initialReal = global?.initialRealTokenReserves;

  for (let i = 0; i < mints.length; i += 100) {
    const chunk = mints.slice(i, i + 100);
    const infos = await connection()
      .getMultipleAccountsInfo(chunk.map((mint) => bondingCurvePda(mint)))
      .catch(() => [] as null[]);
    chunk.forEach((mint, index) => {
      const info = infos[index];
      if (!info) return;
      const curve = PUMP_SDK.decodeBondingCurveNullable(info);
      if (!curve) return;
      let marketCapUsd: number | null = null;
      if (!curve.virtualTokenReserves.isZero()) {
        const capLamports = bondingCurveMarketCap({
          mintSupply: curve.tokenTotalSupply,
          virtualQuoteReserves: curve.virtualQuoteReserves,
          virtualTokenReserves: curve.virtualTokenReserves,
        });
        marketCapUsd = (Number(capLamports.toString()) / LAMPORTS) * sol;
      }
      const progress =
        curve.complete || !initialReal || initialReal.isZero()
          ? curve.complete
            ? 1
            : null
          : Math.max(0, Math.min(1, 1 - Number(curve.realTokenReserves.toString()) / Number(initialReal.toString())));
      result.set(mint, {
        marketCapUsd,
        priceUsd: marketCapUsd !== null ? marketCapUsd / 1_000_000_000 : null,
        progress,
        graduated: curve.complete,
      });
    });
  }

  const dex = await dexscreener(mints);
  for (const mint of mints) {
    const pair = dex.get(mint);
    const current = result.get(mint) ?? { graduated: false, progress: null, marketCapUsd: null, priceUsd: null };
    if (pair) {
      if (current.graduated || current.marketCapUsd === null) {
        current.marketCapUsd = pair.marketCap ?? pair.fdv ?? current.marketCapUsd ?? null;
        current.priceUsd = pair.priceUsd ? Number(pair.priceUsd) : current.priceUsd ?? null;
      }
      current.volume24hUsd = pair.volume?.h24 ?? null;
      current.change24h = pair.priceChange?.h24 ?? null;
    }
    result.set(mint, current);
  }
  return result;
}

/** Coins shown on the home page and markets: Steam, Roblox and Fortnite only. Older coins still open by link. */
export function listedTokens() {
  return visibleTokens(listTokens()).filter((token) => isActiveProvider(token.creatorKey.slice(0, token.creatorKey.indexOf(":"))));
}

function publicCreator(record: CreatorRecord | null) {
  if (!record) return null;
  const { key, provider, providerId, handle, displayName, avatar, url, verified } = record;
  return { key, provider, providerId, handle, displayName, avatar, url, verified };
}

export async function marketTokens(tokens: TokenRecord[] = listTokens()): Promise<MarketToken[]> {
  const cache = marketCache.__arcadesMarkets;
  const fresh = cache && Date.now() - cache.at < 20_000;
  const missing = tokens.map((item) => item.mint).filter((mint) => !fresh || !cache.byMint.has(mint));
  if (missing.length) {
    const live = await liveData(missing);
    const byMint = fresh ? cache.byMint : new Map<string, Partial<MarketToken>>();
    live.forEach((value, mint) => byMint.set(mint, value));
    marketCache.__arcadesMarkets = { at: fresh ? cache.at : Date.now(), byMint };
  }
  const byMint = marketCache.__arcadesMarkets?.byMint ?? new Map();
  return tokens.map((token) => {
    const live = byMint.get(token.mint) ?? {};
    return {
      ...token,
      creator: publicCreator(getCreator(token.creatorKey)),
      marketCapUsd: live.marketCapUsd ?? null,
      priceUsd: live.priceUsd ?? null,
      volume24hUsd: live.volume24hUsd ?? null,
      change24h: live.change24h ?? null,
      progress: live.progress ?? null,
      graduated: Boolean(live.graduated),
    };
  });
}
