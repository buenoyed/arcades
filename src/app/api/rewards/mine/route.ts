import { createPublicKey, verify } from "crypto";
import bs58 from "bs58";
import { z } from "zod";
import { json, rateLimit, requireOrigin } from "@/lib/api";
import { decryptSecret } from "@/lib/crypto";
import { rewardsMessage } from "@/lib/rewards-message";
import { isAddress } from "@/lib/solana";
import { rewardsForWallet, updateReward } from "@/lib/store";

const schema = z.object({
  address: z.string().refine(isAddress),
  message: z.string().max(300),
  signature: z.string().max(120),
});

const SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");
const MAX_AGE_MS = 10 * 60_000;

function validSignature(address: string, message: string, signature: string) {
  try {
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, bs58.decode(address)]), format: "der", type: "spki" });
    return verify(null, Buffer.from(message, "utf8"), key, bs58.decode(signature));
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!rateLimit(request, "rewards-mine", 20, 60_000)) return json({ error: "Too many requests. Wait a minute." }, 429);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid request." }, 400);
  const { address, message, signature } = parsed.data;

  const issuedAt = message.match(/\nIssued: (.+)$/)?.[1] ?? "";
  const age = Date.now() - Date.parse(issuedAt);
  if (message !== rewardsMessage(address, issuedAt) || !(age >= -60_000 && age < MAX_AGE_MS)) {
    return json({ error: "That signature has expired. Sign again." }, 401);
  }
  if (!validSignature(address, message, signature)) return json({ error: "Signature doesn't match this wallet." }, 401);

  const now = new Date().toISOString();
  const prizes = rewardsForWallet(address).filter((reward) => reward.status === "delivered").map((reward) => {
    let redemption: { code: string | null; pin: string | null; link: string | null; instructions: string | null } | null = null;
    if (reward.status === "delivered" && reward.secret) {
      redemption = JSON.parse(decryptSecret(reward.secret));
      if (!reward.revealedAt) updateReward(reward.id, { revealedAt: now });
    }
    return {
      id: reward.id,
      mint: reward.mint,
      symbol: reward.symbol,
      card: reward.card ?? "steam",
      valueUsd: reward.valueUsd,
      product: reward.product,
      status: reward.status,
      createdAt: reward.createdAt,
      redemption,
    };
  });
  return json({ prizes });
}
