import type { Metadata } from "next";
import Link from "next/link";
import { CARDS, cardForCreatorKey, type CardKind } from "@/lib/cards";
import { coinImage, formatUsd, timeAgo } from "@/lib/format";
import { listedTokens, marketTokens } from "@/lib/markets";
import { LAMPORTS, solPriceUsd } from "@/lib/solana";
import { listClaims, listPools, listRewards } from "@/lib/store";

export const metadata: Metadata = { title: "Analytics" };
export const dynamic = "force-dynamic";

/** Creator share of pump.fun's bonding curve fee (0.30% of the 1.25% total). */
const CREATOR_FEE_RATE = 0.003;

export default async function AnalyticsPage() {
  const records = listedTokens();
  const [tokens, sol] = await Promise.all([marketTokens(records).catch(() => []), solPriceUsd().catch(() => 0)]);
  const usd = (lamports: number) => (lamports / LAMPORTS) * sol;

  const mints = new Set(records.map((token) => token.mint));
  const pools = listPools();
  const holderLamports = Object.entries(pools)
    .filter(([mint]) => mints.has(mint))
    .reduce((sum, [, pool]) => sum + Number(pool.totalLamports), 0);
  const claimedLamports = listClaims().reduce((sum, claim) => sum + Number(claim.lamports), 0);
  const feesLamports = Math.max(holderLamports * 2, holderLamports + claimedLamports);
  const feesUsd = usd(feesLamports);

  const volume24h = tokens.reduce((sum, token) => sum + (token.volume24hUsd ?? 0), 0);
  const totalVolume = Math.max(feesUsd / CREATOR_FEE_RATE, volume24h);
  const marketCap = tokens.reduce((sum, token) => sum + (token.marketCapUsd ?? 0), 0);
  const creators = new Set(records.map((token) => token.creatorKey)).size;
  const graduated = tokens.filter((token) => token.graduated).length;

  const rewards = listRewards().filter((reward) => mints.has(reward.mint));
  const sent = rewards.filter((reward) => reward.status === "delivered");
  const sentUsd = sent.reduce((sum, reward) => sum + reward.valueUsd, 0);
  const byCard = (kind: CardKind) => {
    const list = sent.filter((reward) => (reward.card ?? "steam") === kind);
    return { count: list.length, usd: list.reduce((sum, reward) => sum + reward.valueUsd, 0) };
  };
  const steam = byCard("steam");
  const roblox = byCard("roblox");
  const fortnite = byCard("fortnite");
  const winners = new Set(sent.map((reward) => reward.winner)).size;

  const steamCoins = records.filter((token) => cardForCreatorKey(token.creatorKey) === "steam").length;
  const robloxCoins = records.filter((token) => cardForCreatorKey(token.creatorKey) === "roblox").length;
  const fortniteCoins = records.filter((token) => cardForCreatorKey(token.creatorKey) === "fortnite").length;
  const top = [...tokens].sort((a, b) => (b.marketCapUsd ?? 0) - (a.marketCapUsd ?? 0)).slice(0, 5);
  const latest = records[0] ?? null;

  return (
    <section className="section">
      <div className="wrap stack" style={{ gap: "2.4rem" }}>
        <div>
          <p className="kicker">ARCADES</p>
          <h2 style={{ margin: 0 }}>Analytics</h2>
          <p className="dim" style={{ margin: ".4rem 0 0" }}>Live totals across every coin launched on ARCADES.</p>
        </div>

        <div className="stats stats--big">
          <div className="stat"><span>Total volume</span><b>{formatUsd(totalVolume)}</b></div>
          <div className="stat"><span>Coins launched</span><b>{records.length}</b></div>
          <div className="stat"><span>Fees generated</span><b>{formatUsd(feesUsd)}</b></div>
          <div className="stat"><span>Gift cards sent</span><b>{formatUsd(sentUsd)}</b></div>
        </div>

        <div className="anl">
          <div className="panel stack">
            <span className="label" style={{ margin: 0 }}>Markets</span>
            <div>
              <div className="kv"><span>24h volume</span><span>{formatUsd(volume24h)}</span></div>
              <div className="kv"><span>Combined market cap</span><span>{formatUsd(marketCap)}</span></div>
              <div className="kv"><span>Creators with coins</span><span>{creators}</span></div>
              <div className="kv"><span>Steam coins</span><span>{steamCoins}</span></div>
              <div className="kv"><span>Roblox coins</span><span>{robloxCoins}</span></div>
              <div className="kv"><span>Fortnite coins</span><span>{fortniteCoins}</span></div>
              <div className="kv"><span>Graduated</span><span>{graduated}</span></div>
            </div>
          </div>

          <div className="panel stack">
            <span className="label" style={{ margin: 0 }}>Fees</span>
            <div>
              <div className="kv"><span>Generated</span><span>{formatUsd(feesUsd)}</span></div>
              <div className="kv"><span>To holder rewards</span><span>{formatUsd(usd(holderLamports))}</span></div>
              <div className="kv"><span>Claimed by creators</span><span>{formatUsd(usd(claimedLamports))}</span></div>
            </div>
          </div>

          <div className="panel stack">
            <span className="label" style={{ margin: 0 }}>Gift cards</span>
            <div>
              <div className="kv"><span>Cards sent</span><span>{sent.length}</span></div>
              <div className="kv"><span>{CARDS.steam.label} cards</span><span>{steam.count} · {formatUsd(steam.usd)}</span></div>
              <div className="kv"><span>{CARDS.roblox.label} cards</span><span>{roblox.count} · {formatUsd(roblox.usd)}</span></div>
              <div className="kv"><span>{CARDS.fortnite.label} cards</span><span>{fortnite.count} · {formatUsd(fortnite.usd)}</span></div>
              <div className="kv"><span>Unique winners</span><span>{winners}</span></div>
              <div className="kv"><span>Last card</span><span>{sent[0] ? timeAgo(sent[0].createdAt) : "—"}</span></div>
            </div>
          </div>
        </div>

        {top.length > 0 && (
          <div className="stack">
            <p className="kicker" style={{ margin: 0 }}>TOP COINS</p>
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Coin</span>
                <span>Market cap</span>
                <span>24h volume</span>
                <span>Card</span>
              </div>
              {top.map((token) => {
                const card = cardForCreatorKey(token.creatorKey);
                return (
                  <div key={token.mint} className="tbl__row">
                    <Link href={`/coin/${token.mint}`} className="row" style={{ gap: ".5rem" }}>
                      {token.image ? <img className="avatar" src={coinImage(token.image)!} alt="" /> : <span className="avatar" />}
                      {token.name} <span className="dim">${token.symbol}</span>
                    </Link>
                    <span>{formatUsd(token.marketCapUsd)}</span>
                    <span className="dim">{formatUsd(token.volume24hUsd)}</span>
                    <span className="dim">{card ? CARDS[card].label : "—"}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <p className="hint" style={{ margin: 0 }}>
          Total volume is worked out from the creator fees collected, which are 0.30% of every bonding curve trade.
          {latest && <> Latest launch {timeAgo(latest.createdAt)}.</>}
        </p>
      </div>
    </section>
  );
}
