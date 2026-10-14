import { z } from "zod";
import { json, rateLimit, requireOrigin } from "@/lib/api";
import { robloxUser } from "@/lib/identities";
import { linkVerified } from "@/lib/oauth";
import { existingRobloxCode, robloxBioHas } from "@/lib/roblox-verify";

const schema = z.object({ userId: z.string().regex(/^\d{1,20}$/) });

/**
 * Proof of a Roblox account without OAuth: only the owner can put this browser's
 * code in the account's public About text.
 */
export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!rateLimit(request, "roblox-check", 10, 60_000)) return json({ error: "Too many attempts. Wait a minute." }, 429);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Pick a Roblox account first." }, 400);
  const { userId } = parsed.data;

  const code = await existingRobloxCode(userId);
  if (!code) return json({ error: "Get your code first." }, 400);
  try {
    if (!(await robloxBioHas(userId, code))) {
      return json({ error: "We can't see the code on that profile yet. Save your About, wait a few seconds and try again." }, 400);
    }
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Could not reach Roblox." }, 502);
  }

  const user = await robloxUser(userId);
  if (!user) return json({ error: "That Roblox account wasn't found." }, 404);
  await linkVerified([user]);
  return json({ ok: true, key: `roblox:${userId}`, name: user.displayName });
}
