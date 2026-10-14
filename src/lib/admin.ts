import { createHash, timingSafeEqual } from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const COOKIE = "arcades_admin";
const MAX_AGE = 60 * 60 * 12;

function adminKey() {
  const value = process.env.ADMIN_KEY;
  return value && value.length >= 16 ? value : null;
}

export function adminEnabled() {
  return Boolean(adminKey());
}

function secret() {
  return new TextEncoder().encode(process.env.SESSION_SECRET || "");
}

/** Changing ADMIN_KEY signs every admin out. */
function keyTag(key: string) {
  return createHash("sha256").update(`arcades-admin:${key}`).digest("hex").slice(0, 16);
}

export function checkAdminKey(input: string) {
  const key = adminKey();
  if (!key) return false;
  const a = createHash("sha256").update(input).digest();
  const b = createHash("sha256").update(key).digest();
  return timingSafeEqual(a, b);
}

export async function startAdminSession() {
  const key = adminKey();
  if (!key) return;
  const token = await new SignJWT({ admin: keyTag(key) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endAdminSession() {
  (await cookies()).delete(COOKIE);
}

export async function isAdmin() {
  const key = adminKey();
  if (!key) return false;
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.admin === keyTag(key);
  } catch {
    return false;
  }
}
