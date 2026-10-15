import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OwnerClaim } from "@/components/claim-panel";
import { Copy } from "@/components/copy";
import { CARDS, cardForCreatorKey } from "@/lib/cards";
import { creatorBalances } from "@/lib/claim";
import { coinImage, creatorName, creatorPath, formatSol, formatUsd, shortAddress, timeAgo } from "@/lib/format";
import { marketTokens } from "@/lib/markets";
import { providerMeta } from "@/lib/providers";
import { MIN_HOLDING_TOKENS } from "@/lib/env";
import { solPriceUsd } from "@/lib/solana";
import { existingCoinRewardsAddress } from "@/lib/split";
import { getPending, getPool, getToken, isHiddenMint, listRewards } from "@/lib/store";
import { ProviderLogo } from "@/components/logo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ mint: string }>; searchParams: Promise<{ new?: string; pending?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { mint } = await params;
  const token = isHiddenMint(mint) ? null : getToken(mint);
  if (!token) return { title: "Coin" };
  return {
    title: `${token.name} ($${token.symbol})`,
    description: token.description || `A coin funding ${token.creatorKey}`,
    openGraph: { images: token.image ? [coinImage(token.image)!] : ["/assets/img/dice.png"] },
  };
}

export default async function CoinPage({ params, searchParams }: Props) {
  const { mint } = await params;
  const query = await searchParams;
  if (isHiddenMint(mint)) notFound();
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

  const [[token], fees, solUsd] = await Promise.all([
    marketTokens([record]),
    creatorBalances(record.creatorWallet, [record]).catch(() => null),
    solPriceUsd().catch(() => 0),
  ]);
  const creator = token.creator;
  const meta = creator ? providerMeta(creator.provider) : null;
  const pending = fees ? fees.claimableLamports + fees.pendingSplitLamports : null;
  const pool = getPool(record.mint);
  const poolUsd = (Number(pool?.lamports ?? 0) / 1e9) * solUsd;
  const totalUsd = (Number(pool?.totalLamports ?? 0) / 1e9) * solUsd;
  const cardWallet = existingCoinRewardsAddress(record.mint);
  const card = cardForCreatorKey(record.creatorKey);
  const winners = listRewards()
    .filter((reward) => reward.mint === record.mint && reward.status === "delivered")
    .slice(0, 5);

  return (
    <section className="section">
      <div className="wrap stack" style={{ gap: "1.6rem" }}>
        {query.new && <div className="notice notice--ok">Your coin is live on pump.fun. Share it, and every trade funds {creatorName(creator)}.</div>}

        <div className="coinhead">
          {token.image && <img src={coinImage(token.image)!} alt="" />}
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
                {card ? "Half" : "All"} of this coin&apos;s creator fees go to a wallet made only for {creatorName(creator)}.
                Nobody else can withdraw them, the launcher included.
              </p>
              {creator && <a className="link silk" href={creator.url} target="_blank" rel="noreferrer">View on {meta?.label} →</a>}
            </div>

            {creator && <OwnerClaim creatorKey={creator.key} provider={creator.provider} name={creatorName(creator)} next={`/coin/${record.mint}`} />}

            <div className="panel stack">
              <span className="label" style={{ margin: 0 }}>Fee distribution</span>
              {card && record.split ? (
                <div>
                  <div className="kv"><span>Fee config</span><Copy value={record.split.config} /></div>
                  <div className="kv"><span>Status</span><span className="tag tag--ok">Locked</span></div>
                  <div className="kv"><span>{creatorName(creator)} (dev)</span><span>50%</span></div>
                  <div className="kv"><span>Holder {CARDS[card].label} cards</span><span>50%</span></div>
                  {cardWallet && <div className="kv"><span>{CARDS[card].label} card wallet (this coin only)</span><Copy value={cardWallet} /></div>}
                </div>
              ) : card ? (
                <p className="dim" style={{ margin: 0, fontSize: ".85rem" }}>
                  This coin was launched before the 50/50 split. It switches on as soon as the coin is moved over.
                </p>
              ) : (
                <div>
                  <div className="kv"><span>{creatorName(creator)} (dev)</span><span>100%</span></div>
                </div>
              )}
              <p className="hint" style={{ margin: 0 }}>
                {card ? (
                  <>
                    Set and locked in the launch transaction, so nobody can change it. The holder half collects in this
                    coin&apos;s own {CARDS[card].label} card wallet. Whenever it covers a {CARDS[card].name}, one random holder of{" "}
                    {MIN_HOLDING_TOKENS.toLocaleString("en-US")}+ ${token.symbol} wins it. Holding more raises your odds.
                  </>
                ) : (
                  <>Holder gift cards are for Steam, Roblox and Fortnite coins only. Every creator fee from this coin goes to {creatorName(creator)}.</>
                )}
              </p>
            </div>

            {card && (
              <div className="panel stack">
                <span className="label" style={{ margin: 0 }}>Holder rewards · {CARDS[card].name}s</span>
                <div className="kv"><span>Next card prize money</span><span>{formatUsd(poolUsd)}</span></div>
                <div className="kv"><span>Collected for holders ever</span><span>{formatUsd(totalUsd)}</span></div>
                {winners.map((reward) => (
                  <div key={reward.id} className="kv">
                    <span>{shortAddress(reward.winner)} · {timeAgo(reward.createdAt)}</span>
                    <span>{formatUsd(reward.valueUsd)}</span>
                  </div>
                ))}
                <Link href="/rewards" className="btn btn--ghost btn--block">See my odds</Link>
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
