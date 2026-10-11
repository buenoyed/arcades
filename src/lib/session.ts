import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { isProvider } from "@/lib/providers";

export type SessionIdentity = {
  key: string;
  provider: string;
  providerId: string;
  handle: string;
  avatar: string | null;
};

const COOKIE = "arcades_session";
const MAX_AGE = 60 * 60 * 24 * 30;

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) {
    throw new Error("Session secret is not configured");
  }
  return new TextEncoder().encode(value);
}

function parseIdentities(value: unknown): SessionIdentity[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item): SessionIdentity | null => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      if (
        typeof row.key !== "string" ||
        typeof row.provider !== "string" ||
        typeof row.providerId !== "string" ||
        typeof row.handle !== "string" ||
        !isProvider(row.provider)
      ) {
        return null;
      }
      return {
        key: row.key,
        provider: row.provider,
        providerId: row.providerId,
        handle: row.handle,
        avatar: typeof row.avatar === "string" ? row.avatar : null,
      };
    })
    .filter((item): item is SessionIdentity => Boolean(item));
}

export async function getSessionIdentities(): Promise<SessionIdentity[]> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return [];
  try {
    const { payload } = await jwtVerify(token, secret());
    return parseIdentities(payload.identities);
  } catch {
    return [];
  }
}

async function writeSession(identities: SessionIdentity[]) {
  const store = await cookies();
  if (!identities.length) {
    store.delete(COOKIE);
    return;
  }
  const token = await new SignJWT({ identities })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret());
  store.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function addSessionIdentity(identity: SessionIdentity) {
  const current = await getSessionIdentities();
  await writeSession([...current.filter((item) => item.key !== identity.key), identity]);
}

export async function removeSessionIdentity(key?: string) {
  if (!key) {
    await writeSession([]);
    return;
  }
  const current = await getSessionIdentities();
  await writeSession(current.filter((item) => item.key !== key));
}

export async function sessionOwns(key: string) {
  const identities = await getSessionIdentities();
  return identities.some((item) => item.key === key);
}
