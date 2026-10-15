import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { appUrl } from "@/lib/env";
import { ensureCreator, fortniteSignedIn, steamUser, youtubeIdentity, type ResolvedIdentity } from "@/lib/identities";
import { creatorKey, type ProviderId } from "@/lib/providers";
import { addSessionIdentity } from "@/lib/session";

type OAuthProvider = {
  authorizeUrl: string;
  tokenUrl: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  scope: string;
  pkce: boolean;
  basicAuth?: boolean;
  extraAuthorize?: Record<string, string>;
  extraToken?: () => Record<string, string>;
  profile: (accessToken: string) => Promise<ResolvedIdentity[]>;
};

async function getJson<T>(url: string, headers: Record<string, string>) {
  const res = await fetch(url, { headers: { Accept: "application/json", ...headers }, cache: "no-store" });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return (await res.json()) as T;
}

export const OAUTH: Partial<Record<ProviderId, OAuthProvider>> = {
  github: {
    authorizeUrl: "https://github.com/login/oauth/authorize",
    tokenUrl: "https://github.com/login/oauth/access_token",
    clientIdEnv: "GITHUB_CLIENT_ID",
    clientSecretEnv: "GITHUB_CLIENT_SECRET",
    scope: "read:user",
    pkce: false,
    async profile(token) {
      const user = await getJson<{ id: number; login: string; name?: string; avatar_url?: string; html_url: string; public_repos?: number }>(
        "https://api.github.com/user",
        { Authorization: `Bearer ${token}`, "User-Agent": "ARCADES" },
      );
      return [
        {
          provider: "github",
          providerId: String(user.id),
          handle: user.login,
          displayName: user.name || user.login,
          avatar: user.avatar_url ?? null,
          url: user.html_url,
          subtitle: `${user.public_repos ?? 0} repos`,
        },
      ];
    },
  },
  twitter: {
    authorizeUrl: "https://twitter.com/i/oauth2/authorize",
    tokenUrl: "https://api.twitter.com/2/oauth2/token",
    clientIdEnv: "TWITTER_CLIENT_ID",
    clientSecretEnv: "TWITTER_CLIENT_SECRET",
    scope: "users.read tweet.read",
    pkce: true,
    basicAuth: true,
    async profile(token) {
      const me = await getJson<{ data?: { id: string; username: string; name?: string; profile_image_url?: string } }>(
        "https://api.twitter.com/2/users/me?user.fields=profile_image_url,name,username",
        { Authorization: `Bearer ${token}` },
      );
      if (!me.data) throw new Error("x profile");
      return [
        {
          provider: "twitter",
          providerId: me.data.id,
          handle: me.data.username,
          displayName: me.data.name ?? me.data.username,
          avatar: me.data.profile_image_url?.replace("_normal", "_400x400") ?? null,
          url: `https://x.com/${me.data.username}`,
          subtitle: null,
        },
      ];
    },
  },
  twitch: {
    authorizeUrl: "https://id.twitch.tv/oauth2/authorize",
    tokenUrl: "https://id.twitch.tv/oauth2/token",
    clientIdEnv: "TWITCH_CLIENT_ID",
    clientSecretEnv: "TWITCH_CLIENT_SECRET",
    scope: "",
    pkce: false,
    async profile(token) {
      const data = await getJson<{ data?: Array<{ id: string; login: string; display_name: string; profile_image_url?: string }> }>(
        "https://api.twitch.tv/helix/users",
        { Authorization: `Bearer ${token}`, "Client-Id": process.env.TWITCH_CLIENT_ID ?? "" },
      );
      return (data.data ?? []).map((row) => ({
        provider: "twitch" as const,
        providerId: row.id,
        handle: row.login,
        displayName: row.display_name,
        avatar: row.profile_image_url ?? null,
        url: `https://twitch.tv/${row.login}`,
        subtitle: `twitch.tv/${row.login}`,
      }));
    },
  },
  youtube: {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    clientIdEnv: "GOOGLE_CLIENT_ID",
    clientSecretEnv: "GOOGLE_CLIENT_SECRET",
    scope: "https://www.googleapis.com/auth/youtube.readonly",
    pkce: true,
    extraAuthorize: { prompt: "select_account", access_type: "online" },
    async profile(token) {
      const data = await getJson<{ items?: Parameters<typeof youtubeIdentity>[0][] }>(
        "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true",
        { Authorization: `Bearer ${token}` },
      );
      return (data.items ?? []).map(youtubeIdentity);
    },
  },
  roblox: {
    authorizeUrl: "https://apis.roblox.com/oauth/v1/authorize",
    tokenUrl: "https://apis.roblox.com/oauth/v1/token",
    clientIdEnv: "ROBLOX_CLIENT_ID",
    clientSecretEnv: "ROBLOX_CLIENT_SECRET",
    scope: "openid profile",
    pkce: true,
    async profile(token) {
      const me = await getJson<{ sub: string; name?: string; nickname?: string; preferred_username?: string; picture?: string; profile?: string }>(
        "https://apis.roblox.com/oauth/v1/userinfo",
        { Authorization: `Bearer ${token}` },
      );
      const handle = me.preferred_username || me.name || me.sub;
      return [
        {
          provider: "roblox",
          providerId: me.sub,
          handle,
          displayName: me.nickname || handle,
          avatar: me.picture ?? null,
          url: me.profile || `https://www.roblox.com/users/${me.sub}/profile`,
          subtitle: `@${handle}`,
        },
      ];
    },
  },
  fortnite: {
    authorizeUrl: "https://www.epicgames.com/id/authorize",
    tokenUrl: "https://api.epicgames.dev/epic/oauth/v2/token",
    clientIdEnv: "EPIC_CLIENT_ID",
    clientSecretEnv: "EPIC_CLIENT_SECRET",
    scope: "basic_profile",
    pkce: false,
    basicAuth: true,
    extraToken: (): Record<string, string> => {
      const deployment = process.env.EPIC_DEPLOYMENT_ID?.trim();
      return deployment ? { deployment_id: deployment } : {};
    },
    async profile(token) {
      const me = await getJson<{ sub?: string; preferred_username?: string }>(
        "https://api.epicgames.dev/epic/oauth/v2/userInfo",
        { Authorization: `Bearer ${token}` },
      );
      if (!me.sub) throw new Error("epic profile");
      return [fortniteSignedIn(me.sub, me.preferred_username ?? null)];
    },
  },
};

const COOKIE_OPTS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 600,
};

export function callbackUrl(provider: string) {
  return `${appUrl()}/api/auth/${provider}/callback`;
}

export function safeNext(value: string | null | undefined) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/claim";
}

export async function setOAuthState(provider: string, next: string | null, verifier?: string) {
  const state = randomBytes(16).toString("hex");
  const store = await cookies();
  store.set("arcades_oauth", JSON.stringify({ provider, state, verifier: verifier ?? null, next: safeNext(next) }), COOKIE_OPTS);
  return state;
}

export async function takeOAuthState(provider: string, state: string | null) {
  const store = await cookies();
  const raw = store.get("arcades_oauth")?.value;
  store.delete("arcades_oauth");
  if (!raw || !state) return null;
  try {
    const parsed = JSON.parse(raw) as { provider: string; state: string; verifier: string | null; next: string };
    if (parsed.provider !== provider || parsed.state !== state) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function buildAuthorizeUrl(provider: ProviderId, next: string | null) {
  const config = OAUTH[provider];
  if (!config) return null;
  const clientId = process.env[config.clientIdEnv];
  if (!clientId || !process.env[config.clientSecretEnv]) return null;

  const verifier = config.pkce ? randomBytes(32).toString("base64url") : undefined;
  const state = await setOAuthState(provider, next, verifier);
  const url = new URL(config.authorizeUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", callbackUrl(provider));
  if (config.scope) url.searchParams.set("scope", config.scope);
  url.searchParams.set("state", state);
  if (verifier) {
    url.searchParams.set("code_challenge", createHash("sha256").update(verifier).digest("base64url"));
    url.searchParams.set("code_challenge_method", "S256");
  }
  for (const [key, value] of Object.entries(config.extraAuthorize ?? {})) url.searchParams.set(key, value);
  return url;
}

export async function exchangeCode(provider: ProviderId, code: string, verifier: string | null) {
  const config = OAUTH[provider];
  if (!config) throw new Error("Unsupported provider");
  const clientId = process.env[config.clientIdEnv] ?? "";
  const clientSecret = process.env[config.clientSecretEnv] ?? "";
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: callbackUrl(provider),
    client_id: clientId,
  });
  if (!config.basicAuth) body.set("client_secret", clientSecret);
  if (verifier) body.set("code_verifier", verifier);
  for (const [key, value] of Object.entries(config.extraToken?.() ?? {})) body.set(key, value);
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
  if (config.basicAuth) headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
  const res = await fetch(config.tokenUrl, { method: "POST", headers, body, cache: "no-store" });
  const token = (await res.json()) as { access_token?: string; error?: string };
  if (!token.access_token) throw new Error(token.error || `${provider} token exchange failed`);
  return config.profile(token.access_token);
}

// ---------- Sign in through Steam (OpenID 2.0) ----------

const STEAM_OPENID = "https://steamcommunity.com/openid/login";
const OPENID_NS = "http://specs.openid.net/auth/2.0";

export async function buildSteamLoginUrl(next: string | null) {
  const state = await setOAuthState("steamuser", next);
  const url = new URL(STEAM_OPENID);
  url.searchParams.set("openid.ns", OPENID_NS);
  url.searchParams.set("openid.mode", "checkid_setup");
  url.searchParams.set("openid.return_to", `${callbackUrl("steamuser")}?state=${state}`);
  url.searchParams.set("openid.realm", appUrl());
  url.searchParams.set("openid.identity", `${OPENID_NS}/identifier_select`);
  url.searchParams.set("openid.claimed_id", `${OPENID_NS}/identifier_select`);
  return url;
}

/** Asks Steam to confirm the signed assertion, then returns the signed-in account's public profile. */
export async function verifySteamLogin(params: URLSearchParams) {
  if (params.get("openid.mode") !== "id_res" || params.get("openid.op_endpoint") !== STEAM_OPENID) return null;
  if (!params.get("openid.return_to")?.startsWith(`${callbackUrl("steamuser")}?`)) return null;
  const steamId = params.get("openid.claimed_id")?.match(/^https:\/\/steamcommunity\.com\/openid\/id\/(7656119\d{10})$/)?.[1];
  if (!steamId) return null;

  const body = new URLSearchParams();
  for (const [key, value] of params) if (key.startsWith("openid.")) body.set(key, value);
  body.set("openid.mode", "check_authentication");
  const res = await fetch(STEAM_OPENID, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!/is_valid\s*:\s*true/.test(await res.text())) return null;

  return (
    (await steamUser(steamId)) ?? {
      provider: "steamuser" as const,
      providerId: steamId,
      handle: steamId,
      displayName: null,
      avatar: null,
      url: `https://steamcommunity.com/profiles/${steamId}`,
      subtitle: `SteamID ${steamId}`,
    }
  );
}

/** Marks identities as verified, makes sure each has its fee wallet, and adds them to the session. */
export async function linkVerified(identities: ResolvedIdentity[]) {
  for (const identity of identities) {
    const creator = ensureCreator(identity, { verified: true });
    await addSessionIdentity({
      key: creatorKey(identity.provider, identity.providerId),
      provider: identity.provider,
      providerId: identity.providerId,
      handle: identity.handle,
      avatar: creator.avatar,
    });
  }
}
