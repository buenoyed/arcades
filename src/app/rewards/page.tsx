import type { Metadata } from "next";
import Link from "next/link";
import { RewardsMine } from "@/components/rewards-mine";
import { coinImage, formatUsd, shortAddress, timeAgo } from "@/lib/format";
import { rewardsOverview } from "@/lib/rewards";

export const metadata: Metadata = { title: "Holder rewards" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { delivered: "Sent", pending: "Buying card", failed: "Refunded to balance" };

export default async function RewardsPage() {
  const overview = await rewardsOverview();
  const minHolding = overview.minHolding.toLocaleString("en-US");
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
            {overview.roundMinutes} minutes the holder half is shared between every wallet holding {minHolding}+ tokens,
            in proportion to how much each holds. Hold 3% of the eligible supply and you get 3% of every payout. Your share
            builds up, and as soon as it reaches {formatUsd(overview.cardThresholdUsd)} we buy you a Steam gift card
            automatically.
          </p>
          {!overview.live && (
            <div className="notice" style={{ marginTop: "1rem" }}>
              Gift card buying isn&apos;t switched on yet. Holder shares still build up and are paid out as cards once it is.
            </div>
          )}
        </div>

        <RewardsMine />

        <div className="stack">
          <p className="kicker">COINS PAYING HOLDERS</p>
          {overview.coins.length === 0 ? (
            <p className="dim">No coins with holder rewards yet.</p>
          ) : (
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Coin</span>
                <span>Waiting to be shared</span>
                <span>Paid to holders ever</span>
              </div>
              {overview.coins.map((coin) => (
                <Link key={coin.mint} href={`/coin/${coin.mint}`} className="tbl__row">
                  <span className="row" style={{ gap: ".5rem" }}>
                    {coin.image ? <img className="avatar" src={coinImage(coin.image)!} alt="" /> : <span className="avatar" />}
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
          <p className="kicker">RECENT CARDS</p>
          {overview.cards.length === 0 ? (
            <p className="dim">No cards yet. The first goes out when a holder&apos;s share reaches {formatUsd(overview.cardThresholdUsd)}.</p>
          ) : (
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Holder</span>
                <span>Card</span>
                <span>Status</span>
              </div>
              {overview.cards.map((card) => (
                <div key={card.id} className="tbl__row">
                  <span>
                    <a href={`https://solscan.io/account/${card.winner}`} target="_blank" rel="noreferrer">{shortAddress(card.winner)}</a>
                    <span className="dim"> · {timeAgo(card.createdAt)}</span>
                  </span>
                  <span>
                    {formatUsd(card.valueUsd)} Steam{card.symbol && <> · <Link href={`/coin/${card.mint}`}>${card.symbol}</Link></>}
                  </span>
                  <span className={card.status === "delivered" ? "tag tag--ok" : "tag"}>{STATUS[card.status] ?? card.status}</span>
                </div>
              ))}
            </div>
          )}
          <p className="hint">
            {overview.earningHolders} wallets are building toward a card. Each wallet counts with the smaller of its balance
            now and {overview.roundMinutes} minutes ago, so buying right before a payout and selling after earns nothing.
            Liquidity pools, dev wallets and program accounts are excluded. About 12% of each card covers Bitrefill&apos;s
            price and network fees.
          </p>
        </div>
      </div>
    </section>
  );
}
