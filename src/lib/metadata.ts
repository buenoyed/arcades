import { appUrl } from "@/lib/env";

export type MetadataInput = {
  name: string;
  symbol: string;
  description: string;
  image: File;
  twitter?: string | null;
  telegram?: string | null;
  website?: string | null;
};

export type UploadedMetadata = { uri: string; image: string | null };

async function uploadToPump(input: MetadataInput): Promise<UploadedMetadata> {
  const form = new FormData();
  form.append("file", input.image);
  form.append("name", input.name);
  form.append("symbol", input.symbol);
  form.append("description", input.description);
  form.append("twitter", input.twitter ?? "");
  form.append("telegram", input.telegram ?? "");
  form.append("website", input.website ?? "");
  form.append("showName", "true");
  const res = await fetch("https://pump.fun/api/ipfs", {
    method: "POST",
    body: form,
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`pump.fun ipfs ${res.status}`);
  const data = (await res.json()) as { metadataUri?: string; metadata?: { image?: string } };
  if (!data.metadataUri) throw new Error("pump.fun ipfs returned no uri");
  return { uri: data.metadataUri, image: data.metadata?.image ?? null };
}

async function uploadToPinata(input: MetadataInput): Promise<UploadedMetadata> {
  const jwt = process.env.PINATA_JWT;
  if (!jwt) throw new Error("No IPFS fallback configured");
  const gateway = (process.env.PINATA_GATEWAY || "https://gateway.pinata.cloud").replace(/\/$/, "");

  const fileForm = new FormData();
  fileForm.append("file", input.image, input.image.name || "image.png");
  const fileRes = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body: fileForm,
    cache: "no-store",
  });
  const file = (await fileRes.json()) as { IpfsHash?: string };
  if (!file.IpfsHash) throw new Error("Pinata image upload failed");
  const image = `${gateway}/ipfs/${file.IpfsHash}`;

  const metadata = {
    name: input.name,
    symbol: input.symbol,
    description: input.description,
    image,
    showName: true,
    createdOn: appUrl(),
    ...(input.twitter ? { twitter: input.twitter } : {}),
    ...(input.telegram ? { telegram: input.telegram } : {}),
    ...(input.website ? { website: input.website } : {}),
  };
  const jsonRes = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ pinataContent: metadata, pinataMetadata: { name: `${input.symbol}.json` } }),
    cache: "no-store",
  });
  const json = (await jsonRes.json()) as { IpfsHash?: string };
  if (!json.IpfsHash) throw new Error("Pinata metadata upload failed");
  return { uri: `${gateway}/ipfs/${json.IpfsHash}`, image };
}

export async function uploadMetadata(input: MetadataInput) {
  const preferPinata = process.env.METADATA_PROVIDER === "pinata";
  const order = preferPinata ? [uploadToPinata, uploadToPump] : [uploadToPump, uploadToPinata];
  const errors: string[] = [];
  for (const upload of order) {
    try {
      return await upload(input);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  console.error("metadata upload failed", errors);
  throw new Error("Could not upload the coin image. Try again in a moment.");
}
