import { z } from "zod";
import { json, rateLimit, requireOrigin, unauthorized } from "@/lib/api";
import { sessionOwns } from "@/lib/session";
import { getCreator } from "@/lib/store";
import { revealSecret } from "@/lib/vault";

const schema = z.object({ key: z.string().min(3).max(200), confirmed: z.literal(true) });

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!rateLimit(request, "reveal", 5, 60_000)) return json({ error: "Too many attempts. Wait a minute." }, 429);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Confirm that you understand the risk first." }, 400);
  if (!(await sessionOwns(parsed.data.key))) return unauthorized();
  if (!getCreator(parsed.data.key)?.verified) return unauthorized();

  try {
    const { walletAddress, secretKey } = revealSecret(parsed.data.key);
    return json({ walletAddress, secretKey });
  } catch {
    return json({ error: "Could not unlock the creator wallet." }, 500);
  }
}
