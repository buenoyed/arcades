import { z } from "zod";
import { json, requireOrigin, unauthorized } from "@/lib/api";
import { confirmedSignature, forgetCreatorBalances } from "@/lib/claim";
import { sessionOwns } from "@/lib/session";
import { isAddress } from "@/lib/solana";
import { addClaim, getCreator } from "@/lib/store";

const schema = z.object({
  key: z.string().min(3).max(200),
  signature: z.string().min(64).max(100),
  destination: z.string().refine(isAddress),
  lamports: z.coerce.number().int().nonnegative(),
});

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid request." }, 400);
  const { key, signature, destination, lamports } = parsed.data;
  if (!(await sessionOwns(key))) return unauthorized();
  const creator = getCreator(key);
  if (!creator) return json({ error: "Unknown creator." }, 404);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (await confirmedSignature(signature).catch(() => false)) {
      addClaim({ kind: "claim", creatorKey: key, walletAddress: creator.walletAddress, destination, lamports: String(lamports), signature });
      forgetCreatorBalances(creator.walletAddress);
      return json({ ok: true });
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return json({ ok: false, error: "Not confirmed yet." }, 202);
}
