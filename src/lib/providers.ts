export const PROVIDERS = [
  {
    id: "steam",
    label: "Steam game",
    kind: "Game",
    placeholder: "Game name, app ID or store URL",
    blurb: "Back a Steam game. Fees go to whoever publishes it on Steamworks.",
    proof: "The publisher pastes a Steamworks Web API publisher key once. Steam's official partner API confirms the key owns the app. The key is never stored.",
  },
  {
    id: "steamuser",
    label: "Steam account",
    kind: "Player / creator",
    placeholder: "Steam profile URL, custom ID or SteamID64",
    blurb: "Back a person by their Steam profile.",
    proof: "The owner signs in through Steam's official login.",
  },
  {
    id: "itch",
    label: "itch.io",
    kind: "Indie dev",
    placeholder: "itch.io username or name.itch.io",
    blurb: "Back an indie dev on itch.io.",
    proof: "The dev signs in with their itch.io account through itch's official OAuth.",
  },
  {
    id: "roblox",
    label: "Roblox",
    kind: "Roblox dev",
    placeholder: "Roblox username",
    blurb: "Back a Roblox game creator.",
    proof: "The creator puts a one-time code in their Roblox profile About.",
  },
  {
    id: "fortnite",
    label: "Fortnite",
    kind: "Fortnite creator",
    placeholder: "Creator code, fortnite.com/@name or island code",
    blurb: "Back a Fortnite island creator.",
    proof: "The creator signs in with their Epic Games account through Epic's official login.",
  },
  {
    id: "github",
    label: "GitHub",
    kind: "Game dev / studio",
    placeholder: "GitHub username or org",
    blurb: "Back an open-source game dev, engine or modder.",
    proof: "The dev signs in with GitHub OAuth.",
  },
  {
    id: "twitter",
    label: "X",
    kind: "Dev / studio",
    placeholder: "X username",
    blurb: "Back a dev or studio by their X account.",
    proof: "The account signs in with X's official OAuth 2.0.",
  },
  {
    id: "twitch",
    label: "Twitch",
    kind: "Streamer",
    placeholder: "Twitch channel",
    blurb: "Back a gaming streamer.",
    proof: "The streamer signs in with Twitch's official OAuth.",
  },
  {
    id: "youtube",
    label: "YouTube",
    kind: "Gaming channel",
    placeholder: "@handle or channel URL",
    blurb: "Back a gaming YouTuber or devlog channel.",
    proof: "The owner signs in with Google and we read their own channel through the YouTube Data API.",
  },
] as const;

export type ProviderId = (typeof PROVIDERS)[number]["id"];
export type Provider = (typeof PROVIDERS)[number];

/**
 * The platforms you can launch for. The rest stay defined so coins launched for them before
 * still show up and their creators can still sign in and claim.
 */
const ACTIVE_IDS: readonly ProviderId[] = ["steam", "steamuser", "roblox", "fortnite"];
export const ACTIVE_PROVIDERS = PROVIDERS.filter((item) => ACTIVE_IDS.includes(item.id));

export function isActiveProvider(value: string): value is ProviderId {
  return ACTIVE_IDS.some((id) => id === value);
}

export function isProvider(value: string): value is ProviderId {
  return PROVIDERS.some((item) => item.id === value);
}

export function providerMeta(id: string): Provider {
  return PROVIDERS.find((item) => item.id === id) ?? PROVIDERS[0];
}

/** Where "Continue with …" goes. Steam games verify with a Steamworks key instead of a login. */
export function signInHref(provider: string, next = "/claim") {
  const back = encodeURIComponent(next);
  if (provider === "steam" || provider === "roblox") return `/claim/${provider}?next=${back}`;
  return `/api/auth/${provider}?next=${back}`;
}

export function signInLabel(provider: string) {
  if (provider === "steam") return "Verify a Steam game";
  if (provider === "roblox") return "Verify with Roblox";
  if (provider === "steamuser") return "Continue with Steam";
  if (provider === "fortnite") return "Continue with Epic Games";
  return `Continue with ${providerMeta(provider).label}`;
}

export function creatorKey(provider: string, providerId: string) {
  return `${provider}:${providerId}`;
}

export function splitCreatorKey(key: string) {
  const index = key.indexOf(":");
  if (index < 1) return null;
  const provider = key.slice(0, index);
  const providerId = key.slice(index + 1);
  if (!isProvider(provider) || !providerId) return null;
  return { provider, providerId };
}
