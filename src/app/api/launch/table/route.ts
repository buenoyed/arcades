import { z } from "zod";
import { json, rateLimit, requireOrigin } from "@/lib/api";
import { adoptLaunchTable } from "@/lib/launch";
import { isAddress } from "@/lib/solana";

const schema = z.object({ table: z.string().refine(isAddress) });

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!rateLimit(request, "launch-table", 6, 60_000)) return json({ error: "Too many requests. Wait a minute." }, 429);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid request." }, 400);
  const ok = await adoptLaunchTable(parsed.data.table).catch(() => false);
  return ok ? json({ ok: true }) : json({ error: "Setup didn't land on-chain. Try launching again." }, 409);
}
