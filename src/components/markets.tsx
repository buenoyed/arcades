"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CoinCard } from "@/components/coin-card";
import { coinImage, creatorName, formatPct, formatUsd, timeAgo } from "@/lib/format";
import type { MarketToken } from "@/lib/markets";
import { ACTIVE_PROVIDERS, providerMeta } from "@/lib/providers";
import { ProviderLogo } from "@/components/logo";

const SORTS = [
  { id: "new", label: "New" },
  { id: "mcap", label: "Market cap" },
  { id: "volume", label: "Volume" },
];

export function Markets() {
  const [tokens, setTokens] = useState<MarketToken[] | null>(null);
  const [sort, setSort] = useState("new");
  const [provider, setProvider] = useState("");
  const [q, setQ] = useState("");
  const [view, setView] = useState<"grid" | "table">("grid");

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const params = new URLSearchParams({ sort });
      if (provider) params.set("provider", provider);
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/tokens?${params}`).catch(() => null);
      const data = res ? ((await res.json()) as { tokens?: MarketToken[] }) : null;
      if (alive) setTokens(data?.tokens ?? []);
    };
    const timer = setTimeout(load, q ? 300 : 0);
    const interval = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [sort, provider, q]);

  return (
    <div className="stack" style={{ gap: "1.2rem" }}>
      <div className="row">
        <input className="input grow" style={{ maxWidth: 360 }} placeholder="Search coins, games, devs…" value={q} onChange={(event) => setQ(event.target.value)} />
        <div className="tabs">
          {SORTS.map((item) => (
            <button key={item.id} className="tab" aria-pressed={sort === item.id} onClick={() => setSort(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="tabs" style={{ marginLeft: "auto" }}>
          <button className="tab" aria-pressed={view === "grid"} onClick={() => setView("grid")}>Grid</button>
          <button className="tab" aria-pressed={view === "table"} onClick={() => setView("table")}>List</button>
        </div>
      </div>
      <div className="tabs">
        <button className="tab" aria-pressed={!provider} onClick={() => setProvider("")}>All</button>
        {ACTIVE_PROVIDERS.map((item) => (
          <button key={item.id} className="tab" aria-pressed={provider === item.id} onClick={() => setProvider(item.id)}>
            <ProviderLogo id={item.id} size={16} /> {item.label}
          </button>
        ))}
      </div>

      {tokens === null ? (
        <div className="grid">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="skeleton" style={{ height: 210 }} />
          ))}
        </div>
      ) : tokens.length === 0 ? (
        <div className="empty">
          <p>No coins here yet.</p>
          <Link href="/launch" className="btn">Launch one</Link>
        </div>
      ) : view === "grid" ? (
        <div className="grid">
          {tokens.map((token) => (
            <CoinCard key={token.mint} token={token} />
          ))}
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="table">
            <thead>
              <tr>
                <th>Coin</th>
                <th>Fees go to</th>
                <th className="num">Market cap</th>
                <th className="num">24h vol</th>
                <th className="num">24h</th>
                <th className="num">Age</th>
              </tr>
            </thead>
            <tbody>
              {tokens.map((token) => (
                <tr key={token.mint}>
                  <td>
                    <Link href={`/coin/${token.mint}`} className="tcoin">
                      {token.image ? <img src={coinImage(token.image)!} alt="" /> : <span className="avatar" style={{ width: 36, height: 36 }} />}
                      <span>
                        <span className="silk">{token.name}</span>
                        <span className="dim" style={{ display: "block", fontSize: ".78rem" }}>${token.symbol}</span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    {creatorName(token.creator)}{" "}
                    {token.creator && <span className="tag"><ProviderLogo id={token.creator.provider} size={12} /> {providerMeta(token.creator.provider).label}</span>}
                  </td>
                  <td className="num">{formatUsd(token.marketCapUsd)}</td>
                  <td className="num">{formatUsd(token.volume24hUsd)}</td>
                  <td className={`num ${token.change24h && token.change24h < 0 ? "down" : token.change24h ? "up" : "dim"}`}>
                    {formatPct(token.change24h)}
                  </td>
                  <td className="num dim">{timeAgo(token.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
