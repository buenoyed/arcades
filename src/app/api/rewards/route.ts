import { json } from "@/lib/api";
import { rewardsOverview, walletRewards } from "@/lib/rewards";
import { isAddress } from "@/lib/solana";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const wallet = new URL(request.url).searchParams.get("wallet");
  if (wallet) {
    if (!isAddress(wallet)) return json({ error: "Invalid wallet." }, 400);
    return json(await walletRewards(wallet));
  }
  return json(await rewardsOverview());
}
