import { z } from "zod";
import { json, rateLimit, requireOrigin } from "@/lib/api";
import { linkVerified, takeOAuthState } from "@/lib/oauth";

const schema = z.object({ token: z.string().min(10).max(200), state: z.string().min(10).max(100) });

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!rateLimit(request, "itch", 10, 60_000)) return json({ error: "Too many attempts." }, 429);

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid sign-in response." }, 400);
  const saved = await takeOAuthState("itch", parsed.data.state);
  if (!saved) return json({ error: "Sign-in expired. Try again." }, 400);

  const res = await fetch("https://api.itch.io/profile", {
    headers: { Authorization: `Bearer ${parsed.data.token}` },
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as {
    user?: { id: number; username: string; display_name?: string; cover_url?: string; url?: string };
  } | null;
  if (!res.ok || !data?.user?.username) return json({ error: "itch.io did not confirm the account." }, 400);

  const username = data.user.username.toLowerCase();
  await linkVerified([
    {
      provider: "itch",
      providerId: username,
      handle: username,
      displayName: data.user.display_name || data.user.username,
      avatar: data.user.cover_url ?? null,
      url: data.user.url || `https://${username}.itch.io`,
      subtitle: `${username}.itch.io`,
    },
  ]);
  return json({ ok: true, next: saved.next });
}
