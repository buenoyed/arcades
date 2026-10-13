import { NextResponse } from "next/server";
import { appUrl } from "@/lib/env";
import { OAUTH, buildAuthorizeUrl, buildSteamLoginUrl, safeNext, setOAuthState } from "@/lib/oauth";
import { isProvider } from "@/lib/providers";

export async function GET(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const next = new URL(request.url).searchParams.get("next");
  const fail = (reason: string) =>
    NextResponse.redirect(`${appUrl()}${safeNext(next)}?auth=${reason}&provider=${encodeURIComponent(provider)}`);

  if (!isProvider(provider)) return fail("unknown");

  if (provider === "itch") {
    const clientId = process.env.ITCH_CLIENT_ID;
    if (!clientId) return fail("missing");
    const state = await setOAuthState("itch", next);
    const url = new URL("https://itch.io/user/oauth");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("scope", "profile:me");
    url.searchParams.set("response_type", "token");
    url.searchParams.set("redirect_uri", `${appUrl()}/auth/itch`);
    url.searchParams.set("state", state);
    return NextResponse.redirect(url);
  }

  if (provider === "steam") {
    return NextResponse.redirect(`${appUrl()}/claim/steam?next=${encodeURIComponent(safeNext(next))}`);
  }

  if (provider === "steamuser") {
    return NextResponse.redirect(await buildSteamLoginUrl(next));
  }

  if (!OAUTH[provider]) return fail("unknown");
  const url = await buildAuthorizeUrl(provider, next);
  if (!url) return fail("missing");
  return NextResponse.redirect(url);
}
