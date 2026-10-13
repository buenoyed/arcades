import { json, rateLimit } from "@/lib/api";
import { searchIdentities } from "@/lib/identities";
import { creatorKey, isActiveProvider } from "@/lib/providers";
import { getCreator } from "@/lib/store";

export async function GET(request: Request) {
  if (!rateLimit(request, "search", 60, 60_000)) return json({ error: "Slow down a little." }, 429);
  const url = new URL(request.url);
  const provider = url.searchParams.get("provider") ?? "";
  const q = (url.searchParams.get("q") ?? "").slice(0, 200);
  if (!isActiveProvider(provider)) return json({ error: "Unknown platform." }, 400);
  if (q.trim().length < 2) return json({ results: [] });

  try {
    const results = await searchIdentities(provider, q);
    return json({
      results: results.map((item) => {
        const known = getCreator(creatorKey(item.provider, item.providerId));
        return { ...item, key: creatorKey(item.provider, item.providerId), verified: Boolean(known?.verified) };
      }),
    });
  } catch (error) {
    return json({ results: [], error: error instanceof Error ? error.message : "Lookup failed." }, 200);
  }
}
