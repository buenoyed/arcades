import { json } from "@/lib/api";
import { creatorName, creatorPath } from "@/lib/format";
import { getSessionIdentities } from "@/lib/session";
import { getCreator } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Signed-in creator accounts for the header menu. No balances, so it stays cheap. */
export async function GET() {
  const identities = await getSessionIdentities();
  const accounts = identities.flatMap((identity) => {
    const creator = getCreator(identity.key);
    if (!creator) return [];
    return [{ key: creator.key, provider: creator.provider, name: creatorName(creator), avatar: creator.avatar, path: creatorPath(creator) }];
  });
  return json({ accounts });
}
