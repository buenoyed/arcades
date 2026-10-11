import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { errorMessage, json, rateLimit, requireOrigin, unauthorized } from "@/lib/api";
import { buildClaimTransaction } from "@/lib/claim";
import { sessionOwns } from "@/lib/session";
import { isAddress } from "@/lib/solana";
import { getCreator } from "@/lib/store";

const schema = z.object({
  key: z.string().min(3).max(200),
  destination: z.string().refine(isAddress, "Connect the wallet you want paid."),
});

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!rateLimit(request, "claim", 10, 60_000)) return json({ error: "Too many claim attempts. Wait a minute." }, 429);

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, 400);
  const { key, destination } = parsed.data;
  if (!(await sessionOwns(key))) return unauthorized();

  const creator = getCreator(key);
  if (!creator?.verified) return unauthorized();

  try {
    const built = await buildClaimTransaction(key, creator.walletAddress, new PublicKey(destination));
    return json({ transaction: built.transaction, payoutLamports: built.payoutLamports });
  } catch (error) {
    const message = errorMessage(error, "Could not prepare the claim.");
    return json({ error: message }, message === "Nothing to claim yet." ? 200 : 500);
  }
}
