import type { Metadata } from "next";
import Link from "next/link";
import { DocsNav, type DocGroup } from "@/components/docs-nav";
import { ProviderLogo } from "@/components/logo";
import { CREATOR_LAUNCH_FEE_SOL, MIN_HOLDING_TOKENS, REWARDS_ROUND_MINUTES } from "@/lib/env";
import { PROVIDERS } from "@/lib/providers";

export const metadata: Metadata = { title: "Docs" };

const GROUPS: DocGroup[] = [
  { title: "Start", items: [["overview", "Overview"], ["start", "Getting started"]] },
  { title: "Launching", items: [["launch", "Launching a coin"], ["fees", "Fees"], ["rewards", "Holder rewards"], ["platforms", "Platforms"]] },
  { title: "Creators", items: [["claim", "Claiming"], ["wallet", "Your fee wallet"]] },
  { title: "More", items: [["faq", "FAQ"]] },
];

export default function DocsPage() {
  return (
    <section className="section">
      <div className="wrap docs">
        <DocsNav groups={GROUPS} />
        <article className="prose docs__body">
          <section id="overview">
            <h1>Overview</h1>
            <p>
              ARCADES is a pump.fun launchpad for games. You launch a coin for a real Steam game, Steam account, itch.io dev,
              Roblox creator, GitHub project, X account, Twitch streamer or YouTube channel. Half the coin&apos;s fees go to a
              wallet made for that account, not a random address copied from a bio. The other half buys Steam gift cards
              for its holders.
            </p>
            <div className="facts">
              <h4>Key facts</h4>
              <ul>
                <li>You launch here. The coin, bonding curve and trading run on pump.fun.</li>
                <li>Each creator account gets one dedicated Solana wallet for its fees.</li>
                <li>The creator proves the account is theirs with that platform&apos;s official login, then claims.</li>
              </ul>
            </div>
            <h3>How the pieces fit</h3>
            <p>
              A launcher picks a name, image and a creator. ARCADES attaches a wallet to that account and sets it as the
              coin&apos;s creator on pump.fun. People trade. When fees build up, the creator signs in with the same account
              and claims. The SOL lands in a wallet they choose.
            </p>
            <h3>Who this is for</h3>
            <p>
              Fans who want to back a game or dev publicly. Devs and creators who want funding without handing a stranger a
              wallet address. Traders who want to see who a coin is for before they buy.
            </p>
          </section>

          <section id="start">
            <h2>Getting started</h2>
            <ol>
              <li>Connect a Solana wallet (Phantom, Solflare, Backpack and more), or sign in with email, Google, X, Discord, GitHub or Apple to get one.</li>
              <li>Go to <Link className="link" href="/launch">Launch</Link> and pick a platform.</li>
              <li>Search for the game, dev or channel. We look it up through that platform&apos;s official API.</li>
              <li>Add a name, ticker and image, then approve the transaction.</li>
            </ol>
          </section>

          <section id="launch">
            <h2>Launching a coin</h2>
            <p>
              One transaction creates the coin on pump.fun with the creator&apos;s dedicated fee wallet set as its creator. An
              optional dev buy lets you be the first buyer. Your coin shows up on pump.fun, DexScreener and every Solana
              terminal right away.
            </p>
            <p>
              Anyone can launch a coin for any public account, like on pump.fun. That doesn&apos;t mean the creator endorses
              it, and the launcher can never take its fees.
            </p>
          </section>

          <section id="fees">
            <h2>Fees</h2>
            <h3>What a launch costs</h3>
            <table>
              <tbody>
                <tr><td>pump.fun network and account costs</td><td>about 0.02 SOL</td></tr>
                <tr><td>Launch fee, paid to the creator&apos;s fee wallet</td><td>{CREATOR_LAUNCH_FEE_SOL} SOL</td></tr>
                <tr><td>Fee split account on pump.fun (rent)</td><td>about 0.006 SOL</td></tr>
                <tr><td>Dev buy</td><td>optional, your choice</td></tr>
              </tbody>
            </table>
            <h3>Where trading fees go</h3>
            <p>
              pump.fun pays a creator fee on every trade, on the bonding curve and on PumpSwap after graduation. Every coin
              launched on ARCADES uses pump.fun&apos;s fee sharing at a 50/50 split, set and locked inside the launch
              transaction itself, before the first trade:
            </p>
            <table>
              <tbody>
                <tr><td>Creator fee wallet (for example <code>steam:1145360</code>)</td><td>50%</td></tr>
                <tr><td>Steam gift cards for holders</td><td>50%</td></tr>
              </tbody>
            </table>
            <p>
              The split is locked, so nobody can change it later, ARCADES included. Every {REWARDS_ROUND_MINUTES} minutes we
              pay out both halves. The creator&apos;s half waits in their fee wallet until they claim it. The holder half buys
              gift cards automatically. ARCADES takes no cut.
            </p>
          </section>

          <section id="rewards">
            <h2>Holder rewards</h2>
            <ol>
              <li>Every {REWARDS_ROUND_MINUTES} minutes we collect the holder half of each coin&apos;s fees.</li>
              <li>
                It&apos;s shared between every wallet holding at least {MIN_HOLDING_TOKENS.toLocaleString("en-US")} of that
                coin, in proportion to how much each holds. Hold 3% of all eligible tokens and you get 3% of that payout.
              </li>
              <li>Your share adds to a balance, across every ARCADES coin you hold.</li>
              <li>When your balance reaches about $5.60 (a $5 card plus fees), we buy you a Steam gift card through Bitrefill.</li>
              <li>
                Go to <Link className="link" href="/rewards">Rewards</Link> and connect your wallet to see your balance. To
                see your code, sign a message, then redeem it on Steam.
              </li>
            </ol>
            <h3>Example</h3>
            <p>
              A coin pays $20 to holders in one round. Four wallets hold 100k+ tokens: 3M, 1M, 500k and 500k, so 5M in total.
              They get $12, $4, $2 and $2. The first wallet gets a card right away. The others carry their share into the next
              round.
            </p>
            <p>
              Each wallet counts with the smaller of its balance now and {REWARDS_ROUND_MINUTES} minutes earlier, so buying
              just before a payout and selling straight after earns nothing. Liquidity pools, the creator&apos;s fee wallet and
              program accounts are left out. Signing is free and sends no transaction. Cards are US-region Steam Wallet codes.
            </p>
          </section>

          <section id="platforms">
            <h2>Platforms</h2>
            <table>
              <thead>
                <tr><th>Platform</th><th>Who</th><th>How they prove it</th></tr>
              </thead>
              <tbody>
                {PROVIDERS.map((item) => (
                  <tr key={item.id}>
                    <td><span className="row" style={{ gap: ".45rem", flexWrap: "nowrap" }}><ProviderLogo id={item.id} size={16} /> {item.label}</span></td>
                    <td>{item.kind}</td>
                    <td>{item.proof}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3>Steam game or Steam account?</h3>
            <p>
              Pick <b>Steam game</b> to back a game on the Steam store. Steam&apos;s login only proves a personal account, not
              who publishes a game, so the publisher proves it with a Steamworks publisher key. Pick <b>Steam account</b> to
              back a person by their Steam profile. They claim with the normal Sign in through Steam.
            </p>
          </section>

          <section id="claim">
            <h2>Claiming</h2>
            <ol>
              <li>Go to <Link className="link" href="/claim">Claim</Link> and sign in with the account the coin was launched for.</li>
              <li>Connect any Solana wallet. That&apos;s where the money goes.</li>
              <li>Press Claim. One transaction pays your half of the fees, plus any launch fees, to your wallet. Claim whenever you like; nothing is sent automatically.</li>
            </ol>
            <p>The server co-signs only the transaction it built, so the payout can&apos;t be redirected.</p>
          </section>

          <section id="wallet">
            <h2>Your fee wallet</h2>
            <p>
              Each creator account has exactly one fee wallet. You never need to fund it. You can also export its private key
              after signing in and import it into any Solana wallet.
            </p>
            <p>
              Each claim leaves Solana&apos;s rent minimum (about 0.00089 SOL) in the fee wallet so it stays open.
            </p>
          </section>

          <section id="faq">
            <h2>FAQ</h2>
            <p><b>Can I launch a coin for a game I don&apos;t own?</b> Yes, as on pump.fun. You just can&apos;t take its fees. They wait for the real dev.</p>
            <p><b>What if the dev never claims?</b> The fees stay in that account&apos;s wallet and pump.fun vaults. No one else can withdraw them.</p>
            <p><b>Does ARCADES take a cut?</b> No. Half the creator fees go to the creator and half to holders as Steam gift cards. pump.fun&apos;s normal protocol fees apply to trades.</p>
            <p><b>I hold 100,000 tokens. Why no card yet?</b> Your share builds up every round until it reaches a card. Bigger holders and busier coins get there faster.</p>
            <p><b>Is this financial advice?</b> No. Memecoins are extremely risky. Only use money you can lose.</p>
          </section>
        </article>
      </div>
    </section>
  );
}
