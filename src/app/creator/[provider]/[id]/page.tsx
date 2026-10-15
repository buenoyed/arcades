import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CoinCard } from "@/components/coin-card";
import { OwnerClaim } from "@/components/claim-panel";
import { Copy } from "@/components/copy";
import { ProviderLogo } from "@/components/logo";
import { CARDS, cardForProvider, splitText } from "@/lib/cards";
import { creatorBalances } from "@/lib/claim";
import { creatorName, creatorPath, formatSol, formatUsd } from "@/lib/format";
import { marketTokens } from "@/lib/markets";
import { creatorKey, isProvider, providerMeta } from "@/lib/providers";
import { claimsForCreator, getCreator, tokensForCreator, visibleTokens } from "@/lib/store";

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
  const card = cardForProvider(provider);
  const records = tokensForCreator(key);
  const [tokens, balances] = await Promise.all([
    marketTokens(visibleTokens(records)),
    creatorBalances(creator.walletAddress, records).catch(() => null),
  ]);
  const claimed = claimsForCreator(key).reduce((sum, item) => sum + Number(item.lamports), 0);
  const waiting = balances ? balances.claimableLamports + balances.pendingSplitLamports : null;
  const volume = tokens.reduce((sum, token) => sum + (token.volume24hUsd ?? 0), 0);
  const name = creatorName(creator);

  return (
    <section className="section">
      <div className="wrap stack" style={{ gap: "1.6rem" }}>
        <div className="profile">
          {creator.avatar ? <img className="profile__img" src={creator.avatar} alt="" /> : <span className="profile__img" />}
          <div className="grow" style={{ minWidth: 0 }}>
            <p className="kicker row" style={{ margin: 0, gap: ".4rem" }}>
              <ProviderLogo id={meta.id} size={14} /> {meta.label.toUpperCase()} · {meta.kind.toUpperCase()}
            </p>
            <h1>{name}</h1>
            <div className="row">
              {creator.verified ? <span className="tag tag--ok">Verified on ARCADES</span> : <span className="tag">Not claimed yet</span>}
              {card && <span className="tag">{CARDS[card].label} cards for holders</span>}
              {creator.subtitle && <span className="dim" style={{ fontSize: ".85rem" }}>{creator.subtitle}</span>}
              <a className="link silk" href={creator.url} target="_blank" rel="noreferrer">{meta.label} →</a>
            </div>
          </div>
          <Link href="/launch" className="btn">Launch a coin for them</Link>
        </div>

        <div className="stats">
          <div className="stat"><span>Coins</span><b>{tokens.length}</b></div>
          <div className="stat"><span>24h volume</span><b>{formatUsd(volume)}</b></div>
          <div className="stat"><span>Waiting to claim</span><b>{formatSol(waiting)}</b></div>
          <div className="stat"><span>Claimed so far</span><b>{formatSol(claimed)}</b></div>
        </div>

        <div className="cols">
          <div className="stack">
            <p className="kicker" style={{ margin: 0 }}>COINS FOR {name.toUpperCase()}</p>
            {tokens.length ? (
              <div className="grid">
                {tokens.map((token) => (
                  <CoinCard key={token.mint} token={token} />
                ))}
              </div>
            ) : (
              <div className="empty">No coins for {name} yet.</div>
            )}
          </div>

          <aside className="stack sticky">
            <OwnerClaim creatorKey={key} provider={provider} name={name} next={creatorPath(creator)} />
            <div className="panel stack">
              <span className="label" style={{ margin: 0 }}>Fees</span>
              <div>
                <div className="kv"><span>Fee wallet</span><Copy value={creator.walletAddress} /></div>
                <div className="kv"><span>Split</span><span style={{ whiteSpace: "normal", textAlign: "right" }}>{splitText(card, name)}</span></div>
                <div className="kv"><span>Claim with</span><span>{provider === "steam" ? "Steamworks key" : provider === "roblox" ? "Code in Roblox About" : provider === "fortnite" ? "Epic Games login" : `${meta.label} login`}</span></div>
              </div>
              <p className="hint" style={{ margin: 0 }}>
                The fee wallet was made for this {meta.label} account only. Nobody else can withdraw from it, launchers included.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
