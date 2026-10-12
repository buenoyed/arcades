import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CoinCard } from "@/components/coin-card";
import { Copy } from "@/components/copy";
import { creatorBalances } from "@/lib/claim";
import { creatorName, formatSol } from "@/lib/format";
import { marketTokens } from "@/lib/markets";
import { creatorKey, isProvider, providerMeta } from "@/lib/providers";
import { claimsForCreator, getCreator, tokensForCreator } from "@/lib/store";
import { ProviderLogo } from "@/components/logo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ provider: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { provider, id } = await params;
  const creator = isProvider(provider) ? getCreator(creatorKey(provider, decodeURIComponent(id))) : null;
  return { title: creator ? creatorName(creator) : "Creator" };
}

export default async function CreatorPage({ params }: Props) {
  const { provider, id } = await params;
  if (!isProvider(provider)) notFound();
  const key = creatorKey(provider, decodeURIComponent(id));
  const creator = getCreator(key);
  if (!creator) notFound();

  const meta = providerMeta(provider);
  const [tokens, balances] = await Promise.all([
    marketTokens(tokensForCreator(key)),
    creatorBalances(
      creator.walletAddress,
      tokensForCreator(key).filter((token) => token.split).map((token) => token.mint),
    ).catch(() => null),
  ]);
  const claimed = claimsForCreator(key).reduce((sum, item) => sum + Number(item.lamports), 0);
  const waiting = balances ? balances.claimableLamports + balances.pendingSplitLamports : null;

  return (
    <section className="section">
      <div className="wrap stack" style={{ gap: "1.6rem" }}>
        <div className="coinhead">
          {creator.avatar ? <img src={creator.avatar} alt="" /> : <span className="avatar avatar--lg" />}
          <div className="grow">
            <p className="kicker row" style={{ margin: 0, gap: ".4rem" }}><ProviderLogo id={meta.id} size={14} /> {meta.label.toUpperCase()} · {meta.kind.toUpperCase()}</p>
            <h1>{creatorName(creator)}</h1>
            <div className="row">
              {creator.verified ? <span className="tag tag--ok">Verified on ARCADES</span> : <span className="tag">Not claimed yet</span>}
              {creator.subtitle && <span className="dim" style={{ fontSize: ".85rem" }}>{creator.subtitle}</span>}
              <a className="link silk" href={creator.url} target="_blank" rel="noreferrer">{meta.label} →</a>
            </div>
          </div>
          <Link href={`/launch`} className="btn">Launch a coin for them</Link>
        </div>

        <div className="stats">
          <div className="stat"><span>Coins</span><b>{tokens.length}</b></div>
          <div className="stat"><span>Waiting to claim</span><b>{formatSol(waiting)}</b></div>
          <div className="stat"><span>Claimed so far</span><b>{formatSol(claimed)}</b></div>
          <div className="stat"><span>Fee wallet</span><b style={{ fontSize: ".6rem" }}><Copy value={creator.walletAddress} /></b></div>
        </div>

        {!creator.verified && (
          <div className="notice">
            Are you {creatorName(creator)}? Fees are piling up for you.{" "}
            <Link className="link" href="/claim">Prove it with {provider === "steam" ? "your Steamworks key" : `${meta.label}`} and claim →</Link>
          </div>
        )}

        {tokens.length ? (
          <div className="grid">
            {tokens.map((token) => (
              <CoinCard key={token.mint} token={token} />
            ))}
          </div>
        ) : (
          <div className="empty">No coins for {creatorName(creator)} yet.</div>
        )}
      </div>
    </section>
  );
}
