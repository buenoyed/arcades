import { z } from "zod";
import { json, requireOrigin } from "@/lib/api";
import { isAdmin } from "@/lib/admin";
import { updateFundApplication } from "@/lib/store";

const schema = z.object({
  status: z.enum(["pending", "approved", "rejected"]),
  notes: z.string().max(2000).optional(),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!(await isAdmin())) return json({ error: "Not found." }, 404);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid request." }, 400);
  const { id } = await params;
  const updated = updateFundApplication(id, {
    status: parsed.data.status,
    reviewedAt: parsed.data.status === "pending" ? null : new Date().toISOString(),
    ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes || null } : {}),
  });
  if (!updated) return json({ error: "Application not found." }, 404);
  return json({ ok: true });
}
