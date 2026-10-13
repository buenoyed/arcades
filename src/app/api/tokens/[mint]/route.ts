import { json } from "@/lib/api";
import { creatorBalances } from "@/lib/claim";
import { marketTokens } from "@/lib/markets";
import { getToken, isHiddenMint } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const token = isHiddenMint(mint) ? null : getToken(mint);
  if (!token) return json({ error: "Coin not found." }, 404);
  const [market] = await marketTokens([token]);
  const balances = await creatorBalances(token.creatorWallet).catch(() => null);
  return json({ token: market, creatorFees: balances });
}
