import type { Metadata } from "next";
import Link from "next/link";
import { RewardsMine } from "@/components/rewards-mine";
import { formatUsd, shortAddress, timeAgo } from "@/lib/format";
import { rewardsOverview } from "@/lib/rewards";

export const metadata: Metadata = { title: "Holder rewards" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { delivered: "Sent", pending: "Buying card", failed: "Refunded to pool" };

export default async function RewardsPage() {
  const overview = await rewardsOverview();
  return (
    <section className="section">
      <div className="wrap stack" style={{ gap: "2.5rem" }}>
        <div>
          <div className="section__head">
            <div>
              <p className="kicker">FOR HOLDERS</p>
              <h2>Steam gift card rewards</h2>
            </div>
          </div>
          <p className="dim" style={{ maxWidth: "72ch", marginTop: "-.5rem" }}>
            Every coin launched on ARCADES splits its creator fees 50/50: half to the dev, half to its holders. Every{" "}
            {overview.roundMinutes} minutes we collect the holder half, buy Steam gift cards with it, and draw a winner
            from every wallet holding at least {overview.minHolding.toLocaleString("en-US")} tokens of that coin. Your
            chance is proportional to how much you hold. Winners connect their wallet here to see the code.
          </p>
          {!overview.live && (
            <div className="notice" style={{ marginTop: "1rem" }}>
              Gift card buying isn&apos;t switched on yet. Fees still collect in each coin&apos;s pool until it is.
            </div>
          )}
        </div>

        <RewardsMine />

        <div className="stack">
          <p className="kicker">PRIZE POOLS</p>
          {overview.coins.length === 0 ? (
            <p className="dim">No coins with holder rewards yet.</p>
          ) : (
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Coin</span>
                <span>Pool now</span>
                <span>Collected ever</span>
              </div>
              {overview.coins.map((coin) => (
                <Link key={coin.mint} href={`/coin/${coin.mint}`} className="tbl__row">
                  <span className="row" style={{ gap: ".5rem" }}>
                    {coin.image ? <img className="avatar" src={coin.image} alt="" /> : <span className="avatar" />}
                    {coin.name} <span className="dim">${coin.symbol}</span>
                  </span>
                  <span>{formatUsd(coin.poolUsd)}</span>
                  <span className="dim">{formatUsd(coin.totalUsd)}</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          <p className="kicker">RECENT WINNERS</p>
          {overview.draws.length === 0 ? (
            <p className="dim">No draws yet. The first card is bought once a pool reaches the smallest card value.</p>
          ) : (
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Winner</span>
                <span>Prize</span>
                <span>Odds</span>
                <span>Status</span>
              </div>
              {overview.draws.map((draw) => (
                <div key={draw.id} className="tbl__row" title={`Draw seed: ${draw.seed}`}>
                  <span>
                    <a href={`https://solscan.io/account/${draw.winner}`} target="_blank" rel="noreferrer">{shortAddress(draw.winner)}</a>
                    <span className="dim"> · {timeAgo(draw.createdAt)}</span>
                  </span>
                  <span>
                    {formatUsd(draw.valueUsd)} Steam · <Link href={`/coin/${draw.mint}`}>${draw.symbol}</Link>
                  </span>
                  <span className="dim">{draw.chance}% of {draw.eligibleHolders}</span>
                  <span className={draw.status === "delivered" ? "tag tag--ok" : "tag"}>{STATUS[draw.status] ?? draw.status}</span>
                </div>
              ))}
            </div>
          )}
          <p className="hint">
            Each draw picks a random point in the total eligible balance using a recent Solana blockhash, so bigger
            holders win more often. Pools, dev wallets and program accounts are excluded.
          </p>
        </div>
      </div>
    </section>
  );
}
