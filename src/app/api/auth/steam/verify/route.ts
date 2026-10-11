import { z } from "zod";
import { json, rateLimit, requireOrigin } from "@/lib/api";
import { steamApp } from "@/lib/identities";
import { linkVerified } from "@/lib/oauth";

const schema = z.object({
  appid: z.string().regex(/^\d{1,10}$/),
  apiKey: z.string().regex(/^[0-9A-Fa-f]{32}$/, "That doesn't look like a Steamworks Web API key."),
});

type PartnerApps = { applist?: { apps?: { app?: Array<{ appid: number; app_name?: string }> } } };

/**
 * Steam has no OAuth for "I publish this game", so publishers prove it with a
 * Steamworks publisher Web API key: only the partner owning that key can list the app.
 * The key is sent straight to Steam and never stored or logged.
 */
export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!rateLimit(request, "steam", 6, 60_000)) return json({ error: "Too many attempts. Wait a minute." }, 429);

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, 400);
  const { appid, apiKey } = parsed.data;

  let apps: Array<{ appid: number }> = [];
  try {
    const res = await fetch(
      `https://partner.steam-api.com/ISteamApps/GetPartnerAppListForWebAPIKey/v2/?key=${encodeURIComponent(apiKey)}`,
      { cache: "no-store", signal: AbortSignal.timeout(10_000) },
    );
    if (res.status === 401 || res.status === 403) {
      return json({ error: "Steam rejected that key. Use a publisher Web API key from Steamworks → Users & Permissions → Manage Groups." }, 400);
    }
    const data = (await res.json()) as PartnerApps;
    apps = data.applist?.apps?.app ?? [];
  } catch {
    return json({ error: "Could not reach Steam. Try again." }, 502);
  }

  if (!apps.some((item) => String(item.appid) === appid)) {
    return json({ error: `That key doesn't have access to app ${appid}.` }, 403);
  }

  const app = await steamApp(appid);
  if (!app) return json({ error: "That app isn't on the Steam store yet." }, 404);
  await linkVerified([app]);
  return json({ ok: true, key: `steam:${appid}`, name: app.displayName });
}
