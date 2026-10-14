import { z } from "zod";
import { json, rateLimit, requireOrigin } from "@/lib/api";
import { robloxCode } from "@/lib/roblox-verify";

const schema = z.object({ userId: z.string().regex(/^\d{1,20}$/), fresh: z.boolean().optional() });

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!rateLimit(request, "roblox-code", 20, 60_000)) return json({ error: "Too many attempts. Wait a minute." }, 429);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Pick a Roblox account first." }, 400);
  return json({ code: await robloxCode(parsed.data.userId, parsed.data.fresh) });
}
