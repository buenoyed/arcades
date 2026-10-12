import { json } from "@/lib/api";
import { creatorBalances } from "@/lib/claim";
import { getSessionIdentities } from "@/lib/session";
import { claimsForCreator, getCreator, tokensForCreator } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const identities = await getSessionIdentities();
  const accounts = await Promise.all(
    identities.map(async (identity) => {
      const creator = getCreator(identity.key);
      if (!creator) return null;
      const splitMints = tokensForCreator(identity.key).filter((token) => token.split).map((token) => token.mint);
      const balances = await creatorBalances(creator.walletAddress, splitMints).catch(() => null);
      const claims = claimsForCreator(identity.key);
      return {
        creator,
        balances,
        coins: tokensForCreator(identity.key).map(({ mint, name, symbol, image }) => ({ mint, name, symbol, image })),
        claimedLamports: claims.reduce((sum, item) => sum + Number(item.lamports), 0),
      };
    }),
  );
  return json({ accounts: accounts.filter(Boolean) });
}
