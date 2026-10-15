import { json, rateLimit, requireOrigin } from "@/lib/api";
import { isOps, opsEnabled } from "@/lib/ops";
import { listVaults, revealSecret } from "@/lib/vault";

/** Private keys are only sent on request, never rendered into the page. */
export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!opsEnabled()) return json({ error: "Not found." }, 404);
  if (!(await isOps())) return json({ error: "Enter the ops phrase again." }, 401);
  if (!rateLimit(request, "ops-keys", 60, 60_000)) return json({ error: "Too many requests." }, 429);
  const body = (await request.json().catch(() => null)) as { keys?: unknown } | null;
  const known = new Set(listVaults().map((vault) => vault.creatorKey));
  const wanted = Array.isArray(body?.keys) ? body.keys.filter((key): key is string => typeof key === "string" && known.has(key)) : [];
  const secrets: Record<string, string> = {};
  for (const key of wanted) secrets[key] = revealSecret(key).secretKey;
  return json({ secrets });
}
