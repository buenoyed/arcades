import { json, rateLimit, requireOrigin } from "@/lib/api";
import { adminEnabled, checkAdminKey, endAdminSession, startAdminSession } from "@/lib/admin";

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!adminEnabled()) return json({ error: "Not found." }, 404);
  if (!rateLimit(request, "admin-login", 5, 10 * 60_000)) return json({ error: "Too many attempts. Try again in 10 minutes." }, 429);
  const body = (await request.json().catch(() => null)) as { key?: unknown } | null;
  if (typeof body?.key !== "string" || !checkAdminKey(body.key)) return json({ error: "Wrong key." }, 401);
  await startAdminSession();
  return json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  await endAdminSession();
  return json({ ok: true });
}
