import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminLogin, AdminLogout, ApplicationActions } from "@/components/admin";
import { Copy } from "@/components/copy";
import { adminEnabled, isAdmin } from "@/lib/admin";
import { formatSol, formatUsd, shortAddress, timeAgo } from "@/lib/format";
import { buyingPausedReason } from "@/lib/rewards";
import {
  getLaunchTable,
  listClaims,
  listCreators,
  listFundApplications,
  listPending,
  listPools,
  listRewards,
  listTokens,
  rewardsStatus,
} from "@/lib/store";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const sol = (lamports: string | number) => formatSol(Number(lamports));

function Solscan({ value, kind = "account" }: { value: string; kind?: "account" | "tx" }) {
  return (
    <a href={`https://solscan.io/${kind}/${value}`} target="_blank" rel="noreferrer">
      {shortAddress(value)}
    </a>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="notice" style={{ minWidth: 150 }}>
      <div className="kicker" style={{ margin: 0 }}>{label}</div>
      <div style={{ fontSize: "1.3rem" }}>{value}</div>
    </div>
  );
}

export default async function AdminPage() {
  if (!adminEnabled()) notFound();

  if (!(await isAdmin())) {
    return (
      <section className="section">
        <div className="wrap stack">
          <p className="kicker">ADMIN</p>
          <h2>Enter the admin key</h2>
          <AdminLogin />
        </div>
      </section>
    );
  }

  const applications = listFundApplications();
  const tokens = [...listTokens()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pending = listPending();
  const claims = listClaims();
  const rewards = listRewards();
  const pools = Object.entries(listPools());
  const creators = [...listCreators()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const status = rewardsStatus();
  const paused = buyingPausedReason();
  const symbols = new Map(tokens.map((t) => [t.mint, t.symbol]));
  const claimedLamports = claims.reduce((sum, c) => sum + BigInt(c.lamports), 0n);

  return (
    <section className="section">
      <div className="wrap stack" style={{ gap: "2.5rem" }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <p className="kicker">ADMIN</p>
            <h2>Everything on the site</h2>
          </div>
          <AdminLogout />
        </div>

        <div className="row" style={{ gap: "1rem", flexWrap: "wrap" }}>
          <Stat label="Applications" value={`${applications.filter((a) => a.status === "pending").length} new / ${applications.length}`} />
          <Stat label="Coins" value={tokens.length} />
          <Stat label="With 50/50 split" value={tokens.filter((t) => t.split).length} />
          <Stat label="Creators" value={creators.length} />
          <Stat label="Verified creators" value={creators.filter((c) => c.verified).length} />
          <Stat label="Claimed by devs" value={sol(claimedLamports.toString())} />
          <Stat label="Card draws" value={rewards.length} />
        </div>

        <div className="notice">
          Rewards worker last ran {status.lastRunAt ? timeAgo(status.lastRunAt) : "never"}
          {status.lastError ? <span style={{ color: "var(--down)" }}> · last error: {status.lastError}</span> : " · no errors"}
          {" · "}launch table {getLaunchTable() ? <Solscan value={getLaunchTable()!} /> : "not created yet"}
        </div>
        {paused && <div className="notice notice--err">Gift card buying on hold: {paused}</div>}

        <div className="stack">
          <p className="kicker">FUND APPLICATIONS ({applications.length})</p>
          {applications.length === 0 ? (
            <p className="dim">No applications yet.</p>
          ) : (
            applications.map((app) => (
              <div key={app.id} className="notice stack" style={{ gap: ".6rem" }}>
                <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <strong>{app.name}</strong>
                  <span className="row" style={{ gap: ".5rem" }}>
                    <span className={app.status === "approved" ? "tag tag--ok" : app.status === "pending" ? "tag tag--on" : "tag"}>{app.status}</span>
                    <span className="dim">{timeAgo(app.createdAt)}</span>
                  </span>
                </div>
                <div className="row" style={{ gap: "1rem", flexWrap: "wrap" }}>
                  <a href={`mailto:${app.email}`}>{app.email}</a>
                  {app.twitter && (
                    <a href={`https://x.com/${app.twitter}`} target="_blank" rel="noreferrer">@{app.twitter}</a>
                  )}
                </div>
                <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{app.idea}</p>
                {app.details && <p className="dim" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{app.details}</p>}
                <ApplicationActions id={app.id} status={app.status} notes={app.notes} />
              </div>
            ))
          )}
        </div>

        <div className="stack">
          <p className="kicker">COINS ({tokens.length})</p>
          {tokens.length === 0 ? (
            <p className="dim">No coins yet.</p>
          ) : (
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Coin</span>
                <span>For</span>
                <span>Launched by</span>
                <span>Split</span>
                <span>When</span>
              </div>
              {tokens.map((t) => (
                <div key={t.mint} className="tbl__row">
                  <Link href={`/coin/${t.mint}`}>
                    {t.name} <span className="dim">${t.symbol}</span>
                  </Link>
                  <span className="dim">{t.creatorKey}</span>
                  <Solscan value={t.launcher} />
                  <span className={t.split ? "tag tag--ok" : "tag"}>{t.split ? "50/50" : "none"}</span>
                  <a href={`https://solscan.io/tx/${t.signature}`} target="_blank" rel="noreferrer" className="dim">{timeAgo(t.createdAt)}</a>
                </div>
              ))}
            </div>
          )}
        </div>

        {pending.length > 0 && (
          <div className="stack">
            <p className="kicker">LAUNCHES IN PROGRESS ({pending.length})</p>
            <div className="tbl">
              {pending.map((p) => (
                <div key={p.mint} className="tbl__row">
                  <span>{p.name} <span className="dim">${p.symbol}</span></span>
                  <span className="dim">{p.creatorKey}</span>
                  <Solscan value={p.launcher} />
                  <Solscan value={p.mint} />
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="stack">
          <p className="kicker">CREATORS ({creators.length})</p>
          {creators.length === 0 ? (
            <p className="dim">No creators yet.</p>
          ) : (
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Creator</span>
                <span>Platform</span>
                <span>Fee wallet</span>
                <span>Verified</span>
              </div>
              {creators.map((c) => (
                <div key={c.key} className="tbl__row">
                  <a href={c.url} target="_blank" rel="noreferrer">{c.displayName || c.handle}</a>
                  <span className="dim">{c.provider}</span>
                  <Copy value={c.walletAddress} />
                  <span className={c.verified ? "tag tag--ok" : "tag"}>{c.verified ? "yes" : "no"}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          <p className="kicker">DEV CLAIMS ({claims.length})</p>
          {claims.length === 0 ? (
            <p className="dim">No claims yet.</p>
          ) : (
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Creator</span>
                <span>Type</span>
                <span>Amount</span>
                <span>To</span>
                <span>When</span>
              </div>
              {claims.map((c) => (
                <div key={c.id} className="tbl__row">
                  <span className="dim">{c.creatorKey}</span>
                  <span>{c.kind}</span>
                  <span>{sol(c.lamports)}</span>
                  <Solscan value={c.destination} />
                  <a href={`https://solscan.io/tx/${c.signature}`} target="_blank" rel="noreferrer" className="dim">{timeAgo(c.createdAt)}</a>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          <p className="kicker">PRIZE MONEY PER COIN</p>
          {pools.length === 0 ? (
            <p className="dim">Nothing collected yet.</p>
          ) : (
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Coin</span>
                <span>Now</span>
                <span>Collected ever</span>
                <span>Updated</span>
              </div>
              {pools.map(([mint, pool]) => (
                <div key={mint} className="tbl__row">
                  <Link href={`/coin/${mint}`}>${symbols.get(mint) ?? shortAddress(mint)}</Link>
                  <span>{sol(pool.lamports)}</span>
                  <span className="dim">{sol(pool.totalLamports)}</span>
                  <span className="dim">{pool.updatedAt ? timeAgo(pool.updatedAt) : "—"}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          <p className="kicker">GIFT CARD DRAWS ({rewards.length})</p>
          {rewards.length === 0 ? (
            <p className="dim">No draws yet.</p>
          ) : (
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Coin</span>
                <span>Winner</span>
                <span>Prize</span>
                <span>Status</span>
                <span>When</span>
              </div>
              {rewards.map((r) => (
                <div key={r.id} className="tbl__row" title={r.error ?? r.seed}>
                  <Link href={`/coin/${r.mint}`}>${r.symbol}</Link>
                  <Solscan value={r.winner} />
                  <span>
                    {formatUsd(r.valueUsd)} <span className="dim">· {sol(r.priceLamports)}</span>
                  </span>
                  <span className={r.status === "delivered" ? "tag tag--ok" : "tag"}>
                    {r.status}
                    {r.revealedAt ? " · seen" : ""}
                    {r.status === "failed" && r.error ? ` · ${r.error}` : ""}
                  </span>
                  <span className="dim">{timeAgo(r.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
