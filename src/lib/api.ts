import { NextResponse } from "next/server";
import { appUrl } from "@/lib/env";

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function unauthorized(message = "Sign in with that account first.") {
  return json({ error: message }, 401);
}

/** Rejects cross-site POSTs. Same-origin fetches always send Origin on POST. */
export function requireOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const allowed = new Set([appUrl(), new URL(request.url).origin]);
  return allowed.has(origin.replace(/\/$/, ""));
}

const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(request: Request, scope: string, limit: number, windowMs: number) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local";
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

export function errorMessage(error: unknown, fallback = "Something went wrong.") {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
