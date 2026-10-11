import { z } from "zod";
import { json, requireOrigin } from "@/lib/api";
import { removeSessionIdentity } from "@/lib/session";

const schema = z.object({ key: z.string().max(200).optional() });

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  await removeSessionIdentity(parsed.success ? parsed.data.key : undefined);
  return json({ ok: true });
}
