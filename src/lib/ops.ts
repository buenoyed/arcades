import { createHash, timingSafeEqual } from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const COOKIE = "arcades_ops";
const MAX_AGE = 60 * 30;

/** /ops shows every private key, so it stays off unless OPS_PASSPHRASE is long. */
function passphrase() {
  const value = process.env.OPS_PASSPHRASE;
  return value && value.length >= 24 ? value : null;
}

export function opsEnabled() {
  return Boolean(passphrase());
}

function secret() {
  return new TextEncoder().encode(process.env.SESSION_SECRET || "");
}

/** Changing OPS_PASSPHRASE signs every ops session out. */
function phraseTag(phrase: string) {
  return createHash("sha256").update(`arcades-ops:${phrase}`).digest("hex").slice(0, 16);
}

export function checkOpsPassphrase(input: string) {
  const phrase = passphrase();
  if (!phrase) return false;
  const a = createHash("sha256").update(input).digest();
  const b = createHash("sha256").update(phrase).digest();
  return timingSafeEqual(a, b);
}

export async function startOpsSession() {
  const phrase = passphrase();
  if (!phrase) return;
  const token = await new SignJWT({ ops: phraseTag(phrase) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30m")
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endOpsSession() {
  (await cookies()).delete(COOKIE);
}

export async function isOps() {
  const phrase = passphrase();
  if (!phrase) return false;
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.ops === phraseTag(phrase);
  } catch {
    return false;
  }
}
