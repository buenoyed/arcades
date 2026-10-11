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

export async function uploadMetadata(input: MetadataInput) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await uploadToPump(input);
    } catch (error) {
      if (attempt >= 2) {
        console.error("metadata upload failed", error);
        throw new Error("Could not upload the coin image. Try again in a moment.");
      }
    }
  }
}
