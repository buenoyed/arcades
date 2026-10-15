import { json, rateLimit, requireOrigin } from "@/lib/api";
import { checkOpsPassphrase, endOpsSession, opsEnabled, startOpsSession } from "@/lib/ops";

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!opsEnabled()) return json({ error: "Not found." }, 404);
  if (!rateLimit(request, "ops-login", 5, 15 * 60_000)) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
  const body = (await request.json().catch(() => null)) as { phrase?: unknown } | null;
  if (typeof body?.phrase !== "string" || !checkOpsPassphrase(body.phrase)) {
    console.warn("ops login failed", request.headers.get("x-forwarded-for") ?? "local");
    return json({ error: "Wrong phrase." }, 401);
  }
  await startOpsSession();
  return json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  await endOpsSession();
  return json({ ok: true });
}
