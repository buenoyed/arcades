import { creatorKey, type ProviderId } from "@/lib/providers";
import { getCreator, upsertCreator } from "@/lib/store";
import { getOrCreateVault } from "@/lib/vault";

export type ResolvedIdentity = {
  provider: ProviderId;
  providerId: string;
  handle: string;
  displayName: string | null;
  avatar: string | null;
  url: string;
  subtitle: string | null;
};

const UA = "ARCADES/1.0 (+https://usearcades.fun)";
const cache = new Map<string, { value: ResolvedIdentity[]; expiresAt: number }>();
const TTL = 5 * 60_000;

async function getJson<T>(url: string, init?: RequestInit): Promise<{ status: number; data: T | null }> {
  const res = await fetch(url, {
    ...init,
    headers: { "User-Agent": UA, Accept: "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return { status: res.status, data: null };
  return { status: res.status, data: (await res.json()) as T };
}

export function normalizeQuery(provider: ProviderId, value: string) {
  const raw = value.trim().replace(/^@/, "");
  const noScheme = raw.replace(/^https?:\/\//, "").replace(/^www\./, "");
  switch (provider) {
    case "steam": {
      const app = noScheme.match(/store\.steampowered\.com\/app\/(\d+)/i);
      return app?.[1] ?? raw;
    }
    case "steamuser": {
      const profile = noScheme.match(/steamcommunity\.com\/(?:id|profiles)\/([^/?#]+)/i);
      return profile?.[1] ?? raw;
    }
    case "itch": {
      const sub = noScheme.match(/^([a-z0-9_-]+)\.itch\.io/i);
      if (sub?.[1]) return sub[1].toLowerCase();
      const profile = noScheme.match(/^itch\.io\/profile\/([a-z0-9_-]+)/i);
      return (profile?.[1] ?? raw).toLowerCase();
    }
    case "roblox": {
      const user = noScheme.match(/roblox\.com\/users\/(\d+)/i);
      return user?.[1] ?? raw;
    }
    case "fortnite": {
      const island = noScheme.match(/\b(\d{4}-\d{4}-\d{4})\b/);
      if (island?.[1]) return island[1];
      const page = noScheme.match(/fortnite\.com\/@([^/?#]+)/i);
      return (page?.[1] ?? raw).toLowerCase();
    }
    case "github":
      return noScheme.replace(/^github\.com\//i, "").split(/[/?#]/)[0] ?? raw;
    case "twitter":
      return noScheme.replace(/^(x|twitter)\.com\//i, "").split(/[/?#]/)[0] ?? raw;
    case "twitch":
      return (noScheme.replace(/^twitch\.tv\//i, "").split(/[/?#]/)[0] ?? raw).toLowerCase();
    case "youtube": {
      const path = noScheme.replace(/^m\./, "");
      const channel = path.match(/youtube\.com\/channel\/(UC[\w-]+)/i);
      if (channel?.[1]) return channel[1];
      const handle = path.match(/youtube\.com\/@([^/?#]+)/i);
      if (handle?.[1]) return handle[1];
      return path.split(/[/?#]/)[0] ?? path;
    }
  }
}

// ---------- Steam ----------

type SteamAppDetails = Record<
  string,
  {
    success: boolean;
    data?: {
      type?: string;
      name: string;
      steam_appid: number;
      header_image?: string;
      capsule_imagev5?: string;
      developers?: string[];
      publishers?: string[];
    };
  }
>;

export async function steamApp(appid: string): Promise<ResolvedIdentity | null> {
  if (!/^\d{1,10}$/.test(appid)) return null;
  const { data } = await getJson<SteamAppDetails>(
    `https://store.steampowered.com/api/appdetails?appids=${appid}&cc=us&l=en`,
  );
  const row = data?.[appid];
  if (!row?.success || !row.data) return null;
  const devs = row.data.developers?.join(", ");
  return {
    provider: "steam",
    providerId: String(row.data.steam_appid),
    handle: String(row.data.steam_appid),
    displayName: row.data.name,
    avatar: row.data.capsule_imagev5 || row.data.header_image || null,
    url: `https://store.steampowered.com/app/${row.data.steam_appid}`,
    subtitle: devs ? `by ${devs}` : null,
  };
}

async function searchSteam(query: string): Promise<ResolvedIdentity[]> {
  if (/^\d+$/.test(query)) {
    const app = await steamApp(query);
    return app ? [app] : [];
  }
  const { data } = await getJson<{ items?: Array<{ id: number; name: string; tiny_image?: string; type?: string }> }>(
    `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&cc=us&l=en`,
  );
  return (data?.items ?? [])
    .filter((item) => !item.type || item.type === "app")
    .slice(0, 8)
    .map((item) => ({
      provider: "steam" as const,
      providerId: String(item.id),
      handle: String(item.id),
      displayName: item.name,
      avatar: item.tiny_image ?? `https://cdn.cloudflare.steamstatic.com/steam/apps/${item.id}/capsule_231x87.jpg`,
      url: `https://store.steampowered.com/app/${item.id}`,
      subtitle: `Steam app ${item.id}`,
    }));
}

// ---------- Steam accounts ----------

const STEAM_ID64 = /^7656119\d{10}$/;

function xmlField(xml: string, tag: string) {
  const match = xml.match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
  return match?.[1]?.trim() || null;
}

/** Looks up a public Steam profile by SteamID64 or custom URL name (no API key needed). */
export async function steamUser(query: string): Promise<ResolvedIdentity | null> {
  const path = STEAM_ID64.test(query) ? `profiles/${query}` : /^[A-Za-z0-9_-]{2,32}$/.test(query) ? `id/${query}` : null;
  if (!path) return null;
  const res = await fetch(`https://steamcommunity.com/${path}/?xml=1`, {
    headers: { "User-Agent": UA },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const xml = await res.text();
  const id = xmlField(xml, "steamID64");
  if (!id || !STEAM_ID64.test(id)) return null;
  const name = xmlField(xml, "steamID");
  const custom = xmlField(xml, "customURL") || (STEAM_ID64.test(query) ? null : query);
  return {
    provider: "steamuser",
    providerId: id,
    handle: custom || id,
    displayName: name,
    avatar: xmlField(xml, "avatarFull") || xmlField(xml, "avatarMedium"),
    url: `https://steamcommunity.com/profiles/${id}`,
    subtitle: custom ? `steamcommunity.com/id/${custom}` : `SteamID ${id}`,
  };
}

async function searchSteamUser(query: string): Promise<ResolvedIdentity[]> {
  const user = await steamUser(query);
  return user ? [user] : [];
}

// ---------- itch.io ----------

async function searchItch(query: string): Promise<ResolvedIdentity[]> {
  const username = query.toLowerCase();
  if (!/^[a-z0-9_-]{2,40}$/.test(username)) return [];
  const res = await fetch(`https://${username}.itch.io/`, {
    headers: { "User-Agent": UA },
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
  });
  if (res.status !== 200) return [];
  const html = await res.text();
  const title = html.match(/<title>([^<]+)<\/title>/i)?.[1]?.replace(/\s*-\s*itch\.io\s*$/i, "").trim();
  const image = html.match(/<meta property="og:image" content="([^"]+)"/i)?.[1] ?? null;
  return [
    {
      provider: "itch",
      providerId: username,
      handle: username,
      displayName: title || username,
      avatar: image,
      url: `https://${username}.itch.io`,
      subtitle: `${username}.itch.io`,
    },
  ];
}

// ---------- Roblox ----------

async function robloxAvatar(userId: string) {
  const { data } = await getJson<{ data?: Array<{ imageUrl?: string }> }>(
    `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=false`,
  );
  return data?.data?.[0]?.imageUrl ?? null;
}

export async function robloxUser(userId: string): Promise<ResolvedIdentity | null> {
  const { data } = await getJson<{ id: number; name: string; displayName?: string }>(
    `https://users.roblox.com/v1/users/${userId}`,
  );
  if (!data?.id) return null;
  return {
    provider: "roblox",
    providerId: String(data.id),
    handle: data.name,
    displayName: data.displayName || data.name,
    avatar: await robloxAvatar(String(data.id)),
    url: `https://www.roblox.com/users/${data.id}/profile`,
    subtitle: `@${data.name}`,
  };
}

async function searchRoblox(query: string): Promise<ResolvedIdentity[]> {
  if (/^\d+$/.test(query)) {
    const user = await robloxUser(query);
    return user ? [user] : [];
  }
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(query)) return [];
  const { data } = await getJson<{ data?: Array<{ id: number; name: string; displayName?: string }> }>(
    "https://users.roblox.com/v1/usernames/users",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usernames: [query], excludeBannedUsers: true }),
    },
  );
  const row = data?.data?.[0];
  if (!row) return [];
  return [
    {
      provider: "roblox",
      providerId: String(row.id),
      handle: row.name,
      displayName: row.displayName || row.name,
      avatar: await robloxAvatar(String(row.id)),
      url: `https://www.roblox.com/users/${row.id}/profile`,
      subtitle: `@${row.name}`,
    },
  ];
}

// ---------- Fortnite ----------

const ISLAND_CODE = /^\d{4}-\d{4}-\d{4}$/;

function fortniteIdentity(accountId: string, code: string, name: string | null, island: string | null): ResolvedIdentity {
  return {
    provider: "fortnite",
    providerId: accountId,
    handle: code,
    displayName: name || code,
    avatar: null,
    url: `https://www.fortnite.com/@${encodeURIComponent(code)}`,
    subtitle: island ? `Made ${island}` : `@${code}`,
  };
}

/**
 * Finds a Fortnite creator by creator code or by one of their island codes. Island codes go
 * through Epic's public Fortnite Ecosystem API; creator codes map to the Epic account through
 * fortnite-api.com, which is the account they sign in with to claim.
 */
async function searchFortnite(query: string): Promise<ResolvedIdentity[]> {
  let code = query.toLowerCase();
  let island: string | null = null;
  if (ISLAND_CODE.test(query)) {
    const { data } = await getJson<{ creatorCode?: string; title?: string }>(
      `https://api.fortnite.com/ecosystem/v1/islands/${query}`,
    );
    if (!data?.creatorCode) return [];
    code = data.creatorCode.toLowerCase();
    island = data.title?.trim() || null;
  }
  if (!/^[a-z0-9._-]{2,40}$/.test(code)) return [];
  const { data } = await getJson<{ data?: { code?: string; account?: { id?: string; name?: string }; status?: string } }>(
    `https://fortnite-api.com/v2/creatorcode?name=${encodeURIComponent(code)}`,
  );
  const account = data?.data?.account;
  if (!account?.id || !/^[a-f0-9]{32}$/.test(account.id) || data?.data?.status !== "ACTIVE") return [];
  return [fortniteIdentity(account.id, data.data?.code?.toLowerCase() || code, account.name ?? null, island)];
}

/** The signed-in Epic account, keeping the creator code a coin was launched under when we know it. */
export function fortniteSignedIn(accountId: string, displayName: string | null): ResolvedIdentity {
  const known = getCreator(creatorKey("fortnite", accountId));
  if (known) {
    return {
      provider: "fortnite",
      providerId: accountId,
      handle: known.handle,
      displayName: known.displayName || displayName,
      avatar: known.avatar,
      url: known.url,
      subtitle: known.subtitle,
    };
  }
  const name = displayName || accountId;
  return {
    provider: "fortnite",
    providerId: accountId,
    handle: name,
    displayName: name,
    avatar: null,
    url: "https://www.fortnite.com/creative/discover",
    subtitle: "Epic Games account",
  };
}

// ---------- GitHub ----------

async function searchGithub(query: string): Promise<ResolvedIdentity[]> {
  if (!/^[a-zA-Z0-9-]{1,39}$/.test(query)) return [];
  const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const { data } = await getJson<{ id: number; login: string; name?: string; avatar_url?: string; html_url: string; type?: string; public_repos?: number }>(
    `https://api.github.com/users/${encodeURIComponent(query)}`,
    { headers },
  );
  if (!data?.id) return [];
  return [
    {
      provider: "github",
      providerId: String(data.id),
      handle: data.login,
      displayName: data.name || data.login,
      avatar: data.avatar_url ?? null,
      url: data.html_url,
      subtitle: `${data.type === "Organization" ? "Org" : "User"} · ${data.public_repos ?? 0} repos`,
    },
  ];
}

// ---------- X ----------

async function searchTwitter(query: string): Promise<ResolvedIdentity[]> {
  if (!/^[a-zA-Z0-9_]{1,15}$/.test(query)) return [];
  const { data } = await getJson<{
    code?: number;
    user?: { id?: string | number; screen_name?: string; name?: string; followers?: number; avatar_url?: string };
  }>(`https://api.fxtwitter.com/${encodeURIComponent(query)}`);
  if (data?.code !== 200 || !data.user?.screen_name || !data.user.id) return [];
  return [
    {
      provider: "twitter",
      providerId: String(data.user.id),
      handle: data.user.screen_name,
      displayName: data.user.name ?? data.user.screen_name,
      avatar: data.user.avatar_url?.replace("_normal", "_400x400") ?? null,
      url: `https://x.com/${data.user.screen_name}`,
      subtitle: `${(data.user.followers ?? 0).toLocaleString()} followers`,
    },
  ];
}

// ---------- Twitch ----------

let twitchAppToken: { token: string; expiresAt: number } | null = null;

async function twitchToken() {
  const clientId = process.env.TWITCH_CLIENT_ID;
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Twitch lookup is not configured yet.");
  if (twitchAppToken && twitchAppToken.expiresAt > Date.now() + 60_000) return twitchAppToken.token;
  const res = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: "client_credentials" }),
    cache: "no-store",
  });
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error("Twitch lookup failed.");
  twitchAppToken = { token: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return data.access_token;
}

async function twitchGet<T>(path: string) {
  const token = await twitchToken();
  return getJson<T>(`https://api.twitch.tv/helix/${path}`, {
    headers: { Authorization: `Bearer ${token}`, "Client-Id": process.env.TWITCH_CLIENT_ID ?? "" },
  });
}

async function searchTwitch(query: string): Promise<ResolvedIdentity[]> {
  if (!/^[a-zA-Z0-9_]{2,25}$/.test(query)) return [];
  const { data } = await twitchGet<{ data?: Array<{ id: string; login: string; display_name: string; profile_image_url?: string; description?: string }> }>(
    `users?login=${encodeURIComponent(query)}`,
  );
  const exact = (data?.data ?? []).map((row) => ({
    provider: "twitch" as const,
    providerId: row.id,
    handle: row.login,
    displayName: row.display_name,
    avatar: row.profile_image_url ?? null,
    url: `https://twitch.tv/${row.login}`,
    subtitle: `twitch.tv/${row.login}`,
  }));
  if (exact.length) return exact;
  const search = await twitchGet<{ data?: Array<{ id: string; broadcaster_login: string; display_name: string; thumbnail_url?: string; game_name?: string }> }>(
    `search/channels?query=${encodeURIComponent(query)}&first=6`,
  );
  return (search.data?.data ?? []).map((row) => ({
    provider: "twitch" as const,
    providerId: row.id,
    handle: row.broadcaster_login,
    displayName: row.display_name,
    avatar: row.thumbnail_url ?? null,
    url: `https://twitch.tv/${row.broadcaster_login}`,
    subtitle: row.game_name ? `Plays ${row.game_name}` : `twitch.tv/${row.broadcaster_login}`,
  }));
}

// ---------- YouTube ----------

type YoutubeChannels = {
  items?: Array<{
    id: string;
    snippet?: { title?: string; customUrl?: string; thumbnails?: { medium?: { url?: string }; default?: { url?: string } } };
    statistics?: { subscriberCount?: string };
  }>;
};

export function youtubeIdentity(item: NonNullable<YoutubeChannels["items"]>[number]): ResolvedIdentity {
  const handle = item.snippet?.customUrl?.replace(/^@/, "") || item.id;
  const subs = Number(item.statistics?.subscriberCount ?? 0);
  return {
    provider: "youtube",
    providerId: item.id,
    handle,
    displayName: item.snippet?.title ?? handle,
    avatar: item.snippet?.thumbnails?.medium?.url ?? item.snippet?.thumbnails?.default?.url ?? null,
    url: `https://www.youtube.com/channel/${item.id}`,
    subtitle: subs ? `${subs.toLocaleString()} subscribers` : null,
  };
}

async function searchYoutube(query: string): Promise<ResolvedIdentity[]> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new Error("YouTube lookup is not configured yet.");
  const param = /^UC[\w-]{20,}$/.test(query) ? `id=${query}` : `forHandle=${encodeURIComponent(`@${query}`)}`;
  const { data } = await getJson<YoutubeChannels>(
    `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&${param}&key=${key}`,
  );
  return (data?.items ?? []).map(youtubeIdentity);
}

// ---------- public API ----------

const SEARCHERS: Record<ProviderId, (query: string) => Promise<ResolvedIdentity[]>> = {
  steam: searchSteam,
  steamuser: searchSteamUser,
  itch: searchItch,
  roblox: searchRoblox,
  fortnite: searchFortnite,
  github: searchGithub,
  twitter: searchTwitter,
  twitch: searchTwitch,
  youtube: searchYoutube,
};

export async function searchIdentities(provider: ProviderId, rawQuery: string) {
  const query = normalizeQuery(provider, rawQuery);
  if (!query) return [];
  const cacheKey = `${provider}:${query.toLowerCase()}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = await SEARCHERS[provider](query);
  cache.set(cacheKey, { value, expiresAt: Date.now() + TTL });
  return value;
}

/** Re-resolves an identity by its stable ID so clients can't spoof names or avatars. */
export async function resolveExact(provider: ProviderId, providerId: string): Promise<ResolvedIdentity | null> {
  if (provider === "steam") return steamApp(providerId);
  if (provider === "steamuser") return steamUser(providerId);
  if (provider === "roblox") return robloxUser(providerId);
  if (provider === "itch") return (await searchItch(providerId))[0] ?? null;
  const known = getCreator(creatorKey(provider, providerId));
  if (known) {
    return {
      provider,
      providerId,
      handle: known.handle,
      displayName: known.displayName,
      avatar: known.avatar,
      url: known.url,
      subtitle: known.subtitle,
    };
  }
  return null;
}

export async function resolveForLaunch(provider: ProviderId, providerId: string, handle: string) {
  const exact = await resolveExact(provider, providerId);
  if (exact) return exact;
  const results = await searchIdentities(provider, handle);
  return results.find((item) => item.providerId === providerId) ?? null;
}

/** Creates (once) the dedicated fee wallet for an identity and records it. */
export function ensureCreator(identity: ResolvedIdentity, options?: { verified?: boolean }) {
  const key = creatorKey(identity.provider, identity.providerId);
  const vault = getOrCreateVault(key);
  return upsertCreator({
    key,
    provider: identity.provider,
    providerId: identity.providerId,
    handle: identity.handle,
    displayName: identity.displayName,
    avatar: identity.avatar,
    url: identity.url,
    subtitle: identity.subtitle,
    walletAddress: vault.walletAddress,
    verified: options?.verified,
  });
}
