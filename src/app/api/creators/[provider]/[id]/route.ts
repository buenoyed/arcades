import { json } from "@/lib/api";
import { creatorBalances } from "@/lib/claim";
import { marketTokens } from "@/lib/markets";
import { creatorKey, isProvider } from "@/lib/providers";
import { claimsForCreator, getCreator, tokensForCreator } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ provider: string; id: string }> }) {
  const { provider, id } = await params;
  if (!isProvider(provider)) return json({ error: "Unknown platform." }, 404);
  const key = creatorKey(provider, decodeURIComponent(id));
  const creator = getCreator(key);
  if (!creator) return json({ error: "No coins for this creator yet." }, 404);
  const [tokens, balances] = await Promise.all([
    marketTokens(tokensForCreator(key)),
    creatorBalances(
      creator.walletAddress,
      tokensForCreator(key).filter((token) => token.split).map((token) => token.mint),
    ).catch(() => null),
  ]);
  const claims = claimsForCreator(key);
  const claimedLamports = claims.reduce((sum, item) => sum + Number(item.lamports), 0);
  return json({ creator, tokens, balances, claimedLamports, claims: claims.slice(0, 20) });
}
