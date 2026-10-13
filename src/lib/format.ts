export function formatUsd(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value === 0) return "$0";
  return `$${value.toPrecision(3)}`;
}

export function formatSol(lamports: number | null | undefined, digits = 4) {
  if (lamports === null || lamports === undefined || !Number.isFinite(lamports)) return "—";
  const sol = lamports / 1_000_000_000;
  if (sol === 0) return "0 SOL";
  if (sol < 0.0001) return "<0.0001 SOL";
  return `${sol.toFixed(sol >= 100 ? 2 : digits).replace(/\.?0+$/, "")} SOL`;
}

export function formatPct(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
}

export function shortAddress(value: string, size = 4) {
  if (!value) return "";
  return value.length <= size * 2 + 1 ? value : `${value.slice(0, size)}…${value.slice(-size)}`;
}

export function timeAgo(iso: string) {
  const seconds = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function creatorName(creator: { displayName?: string | null; handle: string; provider: string } | null | undefined) {
  if (!creator) return "Unknown";
  if (creator.provider === "steam") return creator.displayName || `App ${creator.handle}`;
  return creator.displayName || creator.handle;
}

/** Public IPFS gateways rate-limit hotlinked images, so coin images load from pump.fun's gateway. */
export function coinImage(url: string | null | undefined) {
  if (!url) return null;
  const cid = url.match(/\/ipfs\/([^/?#]+)/)?.[1];
  return cid ? `https://pump.mypinata.cloud/ipfs/${cid}` : url;
}

export function creatorPath(creator: { provider: string; providerId: string }) {
  return `/creator/${creator.provider}/${encodeURIComponent(creator.providerId)}`;
}
