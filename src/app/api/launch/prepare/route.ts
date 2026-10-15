import { Keypair, PublicKey } from "@solana/web3.js";
import { appUrl } from "@/lib/env";
import { z } from "zod";
import { errorMessage, json, rateLimit, requireOrigin } from "@/lib/api";
import { cardForCreatorKey } from "@/lib/cards";
import { ensureCreator, resolveForLaunch } from "@/lib/identities";
import { buildLaunchTableSetup, buildLaunchTransaction, hasLaunchTable, LaunchesPausedError, MAX_DEV_BUY_SOL } from "@/lib/launch";
import { uploadMetadata } from "@/lib/metadata";
import { isActiveProvider, isProvider } from "@/lib/providers";
import { isAddress } from "@/lib/solana";
import { savePending } from "@/lib/store";
import { unlockKeypair } from "@/lib/vault";

const optionalUrl = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((value) => (value ? value : null))
  .refine((value) => !value || /^https?:\/\//i.test(value), "Links must start with https://");

const schema = z.object({
  launcher: z.string().refine(isAddress, "Connect a Solana wallet first."),
  provider: z.string().refine(isProvider, "Pick who the fees go to."),
  providerId: z.string().min(1).max(100),
  handle: z.string().min(1).max(100),
  name: z.string().trim().min(1, "Name your coin.").max(32, "Name is 32 characters max."),
  symbol: z
    .string()
    .trim()
    .min(1, "Add a ticker.")
    .max(10, "Ticker is 10 characters max.")
    .transform((value) => value.replace(/^\$/, "")),
  description: z.string().trim().max(500).default(""),
  twitter: optionalUrl,
  devBuySol: z.coerce.number().min(0).max(MAX_DEV_BUY_SOL).default(0),
});

const MAX_IMAGE = 4 * 1024 * 1024;

export async function POST(request: Request) {
  if (!requireOrigin(request)) return json({ error: "Invalid origin." }, 403);
  if (!rateLimit(request, "launch", 8, 60_000)) return json({ error: "Too many launches. Wait a minute." }, 429);

  const form = await request.formData().catch(() => null);
  if (!form) return json({ error: "Invalid form." }, 400);
  const image = form.get("image");
  if (!(image instanceof File) || image.size === 0) return json({ error: "Add an image for your coin." }, 400);
  if (image.size > MAX_IMAGE) return json({ error: "Image must be under 4 MB." }, 400);
  if (!/^image\/(png|jpe?g|gif|webp)$/.test(image.type)) return json({ error: "Use a PNG, JPG, GIF or WebP image." }, 400);

  const fields = Object.fromEntries([...form.entries()].filter(([, value]) => typeof value === "string"));
  const parsed = schema.safeParse(fields);
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Check the form." }, 400);
  const input = parsed.data;
  if (!isActiveProvider(input.provider)) return json({ error: "Coins can only be launched for Steam, Roblox or Fortnite." }, 400);

  try {
    if (!(await hasLaunchTable())) {
      return json({ setup: await buildLaunchTableSetup(new PublicKey(input.launcher)) });
    }
    const identity = await resolveForLaunch(input.provider, input.providerId, input.handle);
    if (!identity) return json({ error: "We couldn't find that account anymore. Search again." }, 404);
    const creator = ensureCreator(identity);

    const mint = Keypair.generate();
    const website = `${appUrl()}/coin/${mint.publicKey.toBase58()}`;
    const metadata = await uploadMetadata({
      name: input.name,
      symbol: input.symbol,
      description: input.description,
      image,
      twitter: input.twitter,
      telegram: null,
      website,
    });

    const holderRewards = Boolean(cardForCreatorKey(creator.key));
    const built = await buildLaunchTransaction({
      mint,
      launcher: new PublicKey(input.launcher),
      creatorWallet: unlockKeypair(creator.key),
      holderRewards,
      name: input.name,
      symbol: input.symbol,
      uri: metadata.uri,
      devBuySol: input.devBuySol,
    });

    savePending({
      mint: built.mint,
      name: input.name,
      symbol: input.symbol,
      description: input.description,
      image: metadata.image,
      metadataUri: metadata.uri,
      creatorKey: creator.key,
      creatorWallet: creator.walletAddress,
      launcher: input.launcher,
      twitter: input.twitter,
      telegram: null,
      website,
      splitPrefunded: holderRewards,
      expiresAt: Date.now() + 15 * 60_000,
    });

    return json({
      mint: built.mint,
      transactions: built.transactions,
      creatorWallet: creator.walletAddress,
      creatorKey: creator.key,
    });
  } catch (error) {
    if (error instanceof LaunchesPausedError) return json({ error: error.message }, 503);
    console.error("launch prepare failed", error);
    return json({ error: errorMessage(error, "Could not prepare the launch.") }, 500);
  }
}
