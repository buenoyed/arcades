import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Copy } from "@/components/copy";
import { creatorBalances } from "@/lib/claim";
import { creatorName, creatorPath, formatSol, formatUsd, timeAgo } from "@/lib/format";
import { marketTokens } from "@/lib/markets";
import { providerMeta } from "@/lib/providers";
import { getPending, getToken } from "@/lib/store";
import { ProviderLogo } from "@/components/logo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ mint: string }>; searchParams: Promise<{ new?: string; pending?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { mint } = await params;
  const token = getToken(mint);
  if (!token) return { title: "Coin" };
  return {
    title: `${token.name} ($${token.symbol})`,
    description: token.description || `A coin funding ${token.creatorKey}`,
    openGraph: { images: token.image ? [token.image] : ["/assets/img/dice.png"] },
  };
}

export default async function CoinPage({ params, searchParams }: Props) {
  const { mint } = await params;
  const query = await searchParams;
  const record = getToken(mint);

  if (!record) {
    if (getPending(mint)) {
      return (
        <section className="section">
          <div className="wrap center stack">
            <p className="px" style={{ fontSize: ".8rem" }}>CONFIRMING…</p>
            <p className="dim">Your coin is landing on Solana. This page will be ready in a few seconds, refresh to check.</p>
            <div>
              <a className="btn" href={`/coin/${mint}`}>Refresh</a>
            </div>
          </div>
        </section>
      );
    }
    notFound();
  }

  const [[token], fees] = await Promise.all([marketTokens([record]), creatorBalances(record.creatorWallet).catch(() => null)]);
  const creator = token.creator;
  const meta = creator ? providerMeta(creator.provider) : null;
  const pending = fees ? fees.curveLamports + fees.ammLamports + fees.walletLamports : null;

  return (
    <section className="section">
      <div className="wrap stack" style={{ gap: "1.6rem" }}>
        {query.new && <div className="notice notice--ok">Your coin is live on pump.fun. Share it, and every trade funds {creatorName(creator)}.</div>}

        <div className="coinhead">
          {token.image && <img src={token.image} alt="" />}
          <div className="grow" style={{ minWidth: 240 }}>
            <h1>{token.name}</h1>
            <div className="row">
              <span className="tag tag--on">${token.symbol}</span>
              <Copy value={token.mint} label="CA" />
              <span className="dim" style={{ fontSize: ".85rem" }}>{timeAgo(token.createdAt)}</span>
              {token.graduated && <span className="tag tag--ok">Graduated</span>}
            </div>
          </div>
          <div className="row">
            <a className="btn" href={`https://pump.fun/coin/${token.mint}`} target="_blank" rel="noreferrer">Trade on pump.fun</a>
            <a className="btn btn--ghost" href={`https://dexscreener.com/solana/${token.mint}`} target="_blank" rel="noreferrer">DexScreener</a>
          </div>
        </div>

        <div className="stats">
          <div className="stat"><span>Market cap</span><b>{formatUsd(token.marketCapUsd)}</b></div>
          <div className="stat"><span>24h volume</span><b>{formatUsd(token.volume24hUsd)}</b></div>
          <div className="stat">
            <span>Bonding curve</span>
            <b>{token.graduated ? "100%" : token.progress !== null ? `${(token.progress * 100).toFixed(1)}%` : "—"}</b>
          </div>
          <div className="stat"><span>Unclaimed dev fees</span><b>{formatSol(pending)}</b></div>
        </div>

        <div className="cols">
          <div className="stack">
            <iframe
              className="chart"
              title="Chart"
              src={`https://dexscreener.com/solana/${token.mint}?embed=1&loadChartSettings=0&trades=1&tabs=0&info=0&chartLeftToolbar=0&chartTheme=dark&theme=dark&chartStyle=1&chartType=usd&interval=5`}
            />
            {token.description && (
              <div className="panel">
                <span className="label">About</span>
                <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{token.description}</p>
                <div className="row" style={{ marginTop: ".8rem" }}>
                  {token.twitter && <a className="link" href={token.twitter} target="_blank" rel="noreferrer">X</a>}
                  {token.telegram && <a className="link" href={token.telegram} target="_blank" rel="noreferrer">Telegram</a>}
                  {token.website && <a className="link" href={token.website} target="_blank" rel="noreferrer">Website</a>}
                </div>
              </div>
            )}
          </div>

          <aside className="stack sticky">
            <div className="panel panel--solid stack">
              <span className="label" style={{ margin: 0 }}>Creator fees fund</span>
              {creator && (
                <Link href={creatorPath(creator)} className="row" style={{ flexWrap: "nowrap" }}>
                  {creator.avatar ? <img className="avatar" src={creator.avatar} alt="" /> : <span className="avatar" />}
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="silk" style={{ display: "block" }}>{creatorName(creator)}</span>
                    <span className="dim row" style={{ fontSize: ".8rem", gap: ".35rem" }}>{meta && <ProviderLogo id={meta.id} size={12} />} {meta?.label} · {meta?.kind}</span>
                  </span>
                  {creator.verified ? <span className="tag tag--ok">Verified</span> : <span className="tag">Unclaimed</span>}
                </Link>
              )}
              <div>
                <div className="kv"><span>Fee wallet</span><Copy value={token.creatorWallet} /></div>
                <div className="kv"><span>Waiting to claim</span><span>{formatSol(pending)}</span></div>
                <div className="kv"><span>Launched by</span><Copy value={token.launcher} /></div>
              </div>
              <p className="hint" style={{ margin: 0 }}>
                pump.fun pays this coin's creator fees into a wallet made only for {creatorName(creator)}. Nobody else can
                withdraw them, the launcher included.
              </p>
              {creator && (
                <Link href="/claim" className="btn btn--block">
                  Are you {creatorName(creator)}? Claim
                </Link>
              )}
              {creator && <a className="link silk" href={creator.url} target="_blank" rel="noreferrer">View on {meta?.label} →</a>}
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
