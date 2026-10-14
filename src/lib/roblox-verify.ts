import { createHmac, randomBytes } from "crypto";
import { cookies } from "next/headers";

const COOKIE = "arcades_rbx";

/** Plain words only: Roblox's text filter hides numbers and odd strings in profile bios. */
const WORDS = [
  "apple", "arcade", "banana", "beacon", "blue", "brave", "breeze", "cactus", "candle", "castle", "cherry", "cloud",
  "comet", "coral", "crystal", "dragon", "eagle", "ember", "falcon", "forest", "garden", "gentle", "golden", "harbor",
  "honey", "island", "jungle", "lantern", "lemon", "maple", "meadow", "melon", "meteor", "mint", "moon", "noble",
  "ocean", "olive", "orange", "panda", "pepper", "pixel", "planet", "plum", "quiet", "rabbit", "river", "rocket",
  "sail", "silver", "snow", "sparrow", "spring", "star", "stone", "sunny", "tiger", "tulip", "violet", "wave",
  "willow", "winter", "wolf", "zebra",
];

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("Session secret is not configured");
  return value;
}

function phrase(nonce: string, userId: string) {
  const digest = createHmac("sha256", secret()).update(`roblox:${nonce}:${userId}`).digest();
  return ["arcades", ...Array.from({ length: 4 }, (_, i) => WORDS[digest[i] % WORDS.length])].join(" ");
}

/** The code for this browser and Roblox account. A different browser gets a different code. */
export async function robloxCode(userId: string, fresh = false) {
  const store = await cookies();
  let nonce = store.get(COOKIE)?.value;
  if (!nonce || fresh) {
    nonce = randomBytes(16).toString("hex");
    store.set(COOKIE, nonce, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24,
    });
  }
  return phrase(nonce, userId);
}

export async function existingRobloxCode(userId: string) {
  const nonce = (await cookies()).get(COOKIE)?.value;
  return nonce ? phrase(nonce, userId) : null;
}

const squash = (value: string) => value.toLowerCase().replace(/[^a-z]+/g, " ").trim();

export async function robloxBioHas(userId: string, code: string) {
  const res = await fetch(`https://users.roblox.com/v1/users/${encodeURIComponent(userId)}`, {
    headers: { Accept: "application/json", "Cache-Control": "no-cache" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(res.status === 429 ? "Roblox is busy. Try again in a few seconds." : "Could not reach Roblox. Try again.");
  const data = (await res.json()) as { description?: string };
  return squash(data.description ?? "").includes(squash(code));
}
