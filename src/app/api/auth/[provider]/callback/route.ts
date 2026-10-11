import { NextResponse } from "next/server";
import { appUrl } from "@/lib/env";
import { OAUTH, exchangeCode, linkVerified, takeOAuthState } from "@/lib/oauth";
import { isProvider } from "@/lib/providers";

export async function GET(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const url = new URL(request.url);
  const saved = isProvider(provider) ? await takeOAuthState(provider, url.searchParams.get("state")) : null;
  const next = saved?.next ?? "/claim";
  const redirect = (query: string) => NextResponse.redirect(`${appUrl()}${next}${next.includes("?") ? "&" : "?"}${query}`);

  const code = url.searchParams.get("code");
  if (!isProvider(provider) || !OAUTH[provider] || !saved || !code) {
    return redirect(`auth=failed&provider=${encodeURIComponent(provider)}`);
  }

  try {
    const identities = await exchangeCode(provider, code, saved.verifier);
    if (!identities.length) return redirect(`auth=empty&provider=${provider}`);
    await linkVerified(identities);
    return redirect(`linked=${provider}`);
  } catch (error) {
    console.error(`${provider} oauth failed`, error);
    return redirect(`auth=failed&provider=${provider}`);
  }
}
