import type { Metadata } from "next";
import Link from "next/link";
import { Copy } from "@/components/copy";
import { RewardsMine } from "@/components/rewards-mine";
import { CARDS } from "@/lib/cards";
import { coinImage, formatUsd, shortAddress, timeAgo } from "@/lib/format";
import { rewardsOverview } from "@/lib/rewards";

export const metadata: Metadata = { title: "Holder rewards" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { delivered: "Sent", pending: "Buying card", failed: "Failed" };

export default async function RewardsPage() {
  const overview = await rewardsOverview();
  const minHolding = overview.minHolding.toLocaleString("en-US");
  const cheapest = Math.min(...Object.values(overview.thresholds));
  return (
    <section className="section">
      <div className="wrap stack" style={{ gap: "2.5rem" }}>
        <div>
          <div className="section__head">
            <div>
              <p className="kicker">FOR HOLDERS</p>
              <h2>Steam, Roblox &amp; Fortnite gift card draws</h2>
            </div>
          </div>
          <p className="dim" style={{ maxWidth: "72ch", marginTop: "-.5rem" }}>
            Coins launched for a Steam game or Steam account split their creator fees 50/50: half to the dev, half into that
            coin&apos;s own wallet for {CARDS.steam.name}s. Roblox coins do the same with {CARDS.roblox.name}s, and
            Fortnite creator coins with {CARDS.fortnite.name}s. Every{" "}
            {overview.roundMinutes} minutes, each coin whose wallet can cover a card (from {formatUsd(cheapest)}) buys one
            and draws one random winner from wallets holding {minHolding}+ tokens.
          </p>
          <ul className="dim" style={{ maxWidth: "72ch", fontSize: ".9rem" }}>
            <li>Hold more and your odds go up, but not so much that whales take every card. Your odds grow with the square root of your bag, so 4x the tokens gives 2x the odds.</li>
            <li>Only tokens you also held at the last draw count, so buying right before a draw doesn&apos;t help.</li>
            <li>The last winner of each coin sits out its next draw.</li>
          </ul>
          {!overview.live && (
            <div className="notice" style={{ marginTop: "1rem" }}>
              Gift card buying isn&apos;t switched on yet. Prize money keeps collecting in each coin&apos;s wallet until it is.
            </div>
          )}
        </div>

        <RewardsMine />

        <div className="stack">
          <p className="kicker">PRIZE MONEY PER COIN</p>
          {overview.coins.length === 0 ? (
            <p className="dim">No coins with holder rewards yet.</p>
          ) : (
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Coin</span>
                <span>Card</span>
                <span>Next card</span>
                <span>Collected ever</span>
                <span>Card wallet</span>
              </div>
              {overview.coins.map((coin) => (
                <div key={coin.mint} className="tbl__row">
                  <Link href={`/coin/${coin.mint}`} className="row" style={{ gap: ".5rem" }}>
                    {coin.image ? <img className="avatar" src={coinImage(coin.image)!} alt="" /> : <span className="avatar" />}
                    {coin.name} <span className="dim">${coin.symbol}</span>
                  </Link>
                  <span className="dim">{CARDS[coin.card].label} USD</span>
                  <span>
                    {formatUsd(coin.poolUsd)} <span className="dim">/ {formatUsd(coin.thresholdUsd)}</span>
                  </span>
                  <span className="dim">{formatUsd(coin.totalUsd)}</span>
                  <span>{coin.wallet ? <Copy value={coin.wallet} /> : "—"}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          <p className="kicker">RECENT WINNERS</p>
          {overview.draws.length === 0 ? (
            <p className="dim">No draws yet. The first happens when a coin&apos;s wallet reaches {formatUsd(cheapest)}.</p>
          ) : (
            <div className="tbl">
              <div className="tbl__row tbl__head">
                <span>Winner</span>
                <span>Prize</span>
                <span>Their odds</span>
                <span>Status</span>
              </div>
              {overview.draws.map((draw) => (
                <div key={draw.id} className="tbl__row" title={draw.seed ? `Draw seed: ${draw.seed}` : undefined}>
                  <span>
                    <a href={`https://solscan.io/account/${draw.winner}`} target="_blank" rel="noreferrer">{shortAddress(draw.winner)}</a>
                    <span className="dim"> · {timeAgo(draw.createdAt)}</span>
                  </span>
                  <span>
                    {formatUsd(draw.valueUsd)} {CARDS[draw.card].label} · <Link href={`/coin/${draw.mint}`}>${draw.symbol}</Link>
                  </span>
                  <span className="dim">
                    {draw.odds !== null ? `${draw.odds}%` : "—"}
                    {draw.eligibleHolders ? ` of ${draw.eligibleHolders} holders` : ""}
                  </span>
                  <span className={draw.status === "delivered" ? "tag tag--ok" : "tag"}>{STATUS[draw.status] ?? draw.status}</span>
                </div>
              ))}
            </div>
          )}
          <p className="hint">
            Each draw&apos;s random seed is a finalized Solana blockhash (hover a row to see it), so anyone can check it.
            Liquidity pools, dev wallets and program accounts can&apos;t win.
          </p>
        </div>
      </div>
    </section>
  );
}
