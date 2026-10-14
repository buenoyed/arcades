import { z } from "zod";
import { json, rateLimit, requireOrigin } from "@/lib/api";
import { addFundApplication } from "@/lib/store";

const schema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  email: z.string().email("Valid email is required").max(200),
  twitter: z.string().max(50).optional().transform((val) => val?.replace(/^@/, "") || null),
  idea: z.string().min(10, "Please describe your game idea").max(2000),
  details: z.string().max(5000).optional().transform((val) => val || null),
});

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!rateLimit(request, "fund-apply", 5, 60_000)) return json({ error: "Too many submissions. Please wait a minute." }, 429);

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, 400);

  const application = addFundApplication(parsed.data);
  return json({ ok: true, id: application.id });
}
