import { json } from "@/lib/api";
import { cardForProvider } from "@/lib/cards";
import { creatorBalances } from "@/lib/claim";
import { getSessionIdentities } from "@/lib/session";
import { claimsForCreator, getCreator, tokensForCreator, visibleTokens } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const identities = await getSessionIdentities();
  const accounts = await Promise.all(
    identities.map(async (identity) => {
      const creator = getCreator(identity.key);
      if (!creator) return null;
      const tokens = tokensForCreator(identity.key);
      const balances = await creatorBalances(creator.walletAddress, tokens).catch(() => null);
      const claims = claimsForCreator(identity.key);
      return {
        creator,
        card: cardForProvider(creator.provider),
        balances,
        coins: visibleTokens(tokens).map(({ mint, name, symbol, image }) => ({ mint, name, symbol, image })),
        claimedLamports: claims.reduce((sum, item) => sum + Number(item.lamports), 0),
        claims: claims.slice(0, 10).map(({ id, kind, destination, lamports, signature, createdAt }) => ({ id, kind, destination, lamports, signature, createdAt })),
      };
    }),
  );
  return json({ accounts: accounts.filter(Boolean) });
}
