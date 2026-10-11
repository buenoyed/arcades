import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { errorMessage, json, rateLimit, requireOrigin, unauthorized } from "@/lib/api";
import { withdrawCreatorWallet } from "@/lib/claim";
import { sessionOwns } from "@/lib/session";
import { isAddress } from "@/lib/solana";
import { addClaim, getCreator } from "@/lib/store";

const schema = z.object({
  key: z.string().min(3).max(200),
  destination: z.string().refine(isAddress, "Enter a valid Solana address."),
});

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!rateLimit(request, "withdraw", 6, 60_000)) return json({ error: "Too many attempts. Wait a minute." }, 429);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, 400);
  const { key, destination } = parsed.data;
  if (!(await sessionOwns(key))) return unauthorized();
  const creator = getCreator(key);
  if (!creator?.verified) return unauthorized();
  if (destination === creator.walletAddress) return json({ error: "Pick a different wallet." }, 400);

  try {
    const result = await withdrawCreatorWallet(key, creator.walletAddress, new PublicKey(destination));
    addClaim({
      kind: "withdraw",
      creatorKey: key,
      walletAddress: creator.walletAddress,
      destination,
      lamports: String(result.lamports),
      signature: result.signature,
    });
    return json({ ok: true, ...result });
  } catch (error) {
    return json({ error: errorMessage(error, "Withdraw failed.") }, 400);
  }
}
