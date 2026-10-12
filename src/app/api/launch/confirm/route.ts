import { z } from "zod";
import { json, requireOrigin } from "@/lib/api";
import { verifyLaunched } from "@/lib/launch";
import { setupSplit } from "@/lib/split";
import { addToken, getPending, getToken, takePending } from "@/lib/store";

const schema = z.object({
  mint: z.string().min(32).max(44),
  signature: z.string().min(64).max(100),
  followUps: z.array(z.string().min(64).max(100)).max(3).default([]),
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid request." }, 400);
  const { mint, signature } = parsed.data;

  const existing = getToken(mint);
  if (existing) return json({ ok: true, token: existing });

  const pending = getPending(mint);
  if (!pending) return json({ error: "Unknown launch." }, 404);

  for (let attempt = 0; attempt < 15; attempt += 1) {
    if (await verifyLaunched(mint, pending.creatorWallet).catch(() => false)) {
      takePending(mint);
      const { expiresAt: _expires, ...rest } = pending;
      const token = addToken({ ...rest, signature, createdAt: new Date().toISOString() });
      // The split was created in the launch transaction; this records it.
      const withSplit = await setupSplit(token).catch((error) => {
        console.error("fee split check failed; the rewards worker will retry", mint, error);
        return token;
      });
      return json({ ok: true, token: withSplit ?? token });
    }
    await sleep(2000);
  }
  return json({ ok: false, error: "The coin isn't on-chain yet. Refresh in a moment." }, 202);
}
