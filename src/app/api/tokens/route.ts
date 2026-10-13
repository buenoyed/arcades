import { json } from "@/lib/api";
import { listedTokens, marketTokens } from "@/lib/markets";
import { sweepPending } from "@/lib/sync";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  await sweepPending().catch(() => undefined);
  const url = new URL(request.url);
  const sort = url.searchParams.get("sort") ?? "new";
  const provider = url.searchParams.get("provider");
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();

  let tokens = await marketTokens(listedTokens());
  if (provider) tokens = tokens.filter((item) => item.creator?.provider === provider);
  if (q) {
    tokens = tokens.filter((item) =>
      [item.name, item.symbol, item.mint, item.creator?.handle, item.creator?.displayName]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    );
  }
  if (sort === "mcap") tokens = [...tokens].sort((a, b) => (b.marketCapUsd ?? 0) - (a.marketCapUsd ?? 0));
  if (sort === "volume") tokens = [...tokens].sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0));
  return json({ tokens: tokens.slice(0, 200) });
}
