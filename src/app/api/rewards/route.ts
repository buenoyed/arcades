import { json } from "@/lib/api";
import { rewardsOverview } from "@/lib/rewards";

export const dynamic = "force-dynamic";

export async function GET() {
  return json(await rewardsOverview());
}
