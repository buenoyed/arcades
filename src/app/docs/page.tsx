import type { Metadata } from "next";
import Link from "next/link";
import { PROVIDERS } from "@/lib/providers";
import { ProviderLogo } from "@/components/logo";
import { CREATOR_LAUNCH_FEE_SOL } from "@/lib/env";

export const metadata: Metadata = { title: "Docs" };

const SECTIONS = [
  ["what", "What is ARCADES"],
  ["launch", "Launching a coin"],
  ["fees", "Where the fees go"],
  ["platforms", "Who can receive fees"],
  ["claim", "Claiming as a dev"],
  ["security", "Security"],
  ["faq", "FAQ"],
  ["terms", "Terms"],
] as const;

export default function DocsPage() {
  return (
    <section className="section">
      <div className="wrap docs">
        <nav aria-label="Docs">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`}>{label}</a>
          ))}
        </nav>
        <article className="prose">
          <h1 id="what">ARCADES docs</h1>
          <p>
            ARCADES is a pump.fun launchpad for games. Anyone can launch a coin for a Steam game, an itch.io dev, a
            Roblox creator, a GitHub game project, an X account, a Twitch streamer or a YouTube channel. The coin trades
            on pump.fun like any other, and its creator fees fund the person or studio it was launched for.
          </p>

          <h2 id="launch">Launching a coin</h2>
          <ol>
            <li>Connect a Solana wallet (Phantom, Solflare, Backpack) or sign in with email, Google, X or Discord to get one.</li>
            <li>Pick the platform and search for the game, dev or channel. We look it up through that platform's official API.</li>
            <li>Add a name, ticker, image and optional dev buy.</li>
            <li>Approve one transaction. It creates the coin on pump.fun with the creator's dedicated fee wallet set as the coin's creator.</li>
          </ol>
          <p>
            You pay pump.fun's account rent (about 0.02 SOL), a {CREATOR_LAUNCH_FEE_SOL} SOL launch fee and whatever you
            choose to dev-buy. The launch fee goes straight to the creator's fee wallet, so they can claim it along with
            their trading fees. Your coin shows up on pump.fun, DexScreener and every Solana terminal right away.
          </p>

          <h2 id="fees">Where the fees go</h2>
          <p>
            pump.fun pays a creator fee on every trade to the wallet set as the coin's creator, both on the bonding
            curve and on PumpSwap after graduation. ARCADES makes one wallet per creator identity, for example{" "}
            <code>steam:1145360</code> or <code>itch:somedev</code>, and uses it as the creator of every coin launched
            for them. The launcher never controls it.
          </p>
          <p>
            Fees build up in pump.fun's creator vaults until the verified dev claims. If several coins are launched for
            the same game, they all pay into the same wallet and one claim collects everything.
          </p>

          <h2 id="platforms">Who can receive fees</h2>
          <table>
            <thead>
              <tr><th>Platform</th><th>Who</th><th>How they prove it</th></tr>
            </thead>
            <tbody>
              {PROVIDERS.map((item) => (
                <tr key={item.id}><td><span className="row" style={{ gap: ".45rem", flexWrap: "nowrap" }}><ProviderLogo id={item.id} size={16} /> {item.label}</span></td><td>{item.kind}</td><td>{item.proof}</td></tr>
              ))}
            </tbody>
          </table>

          <h2 id="claim">Claiming as a dev</h2>
          <ol>
            <li>Go to <Link className="link" href="/claim">Claim</Link> and sign in with the account the coin was launched for.</li>
            <li>Connect any Solana wallet. That's where the money goes.</li>
            <li>
              Press Claim. One transaction pulls your fees from pump.fun and PumpSwap and pays them to your wallet. The
              server co-signs only the transaction it built, so the payout can't be redirected.
            </li>
          </ol>
          <p>
            You can also export the fee wallet's private key and import it into any wallet. The first claim leaves
            Solana's rent minimum (about 0.00089 SOL) in the fee wallet so it stays open.
          </p>

          <h2 id="security">Security</h2>
          <ul>
            <li>Each fee wallet key is encrypted with AES-256-GCM, using a server key that never leaves the server.</li>
            <li>Claiming, withdrawing and exporting need a fresh sign-in through the platform's official login.</li>
            <li>Steam publisher keys go straight to Steam's partner API and are never stored or logged.</li>
            <li>Launch and claim transactions are built server-side and signed by your own wallet. ARCADES never sees your wallet's keys.</li>
          </ul>

          <h2 id="faq">FAQ</h2>
          <p><b>Can I launch a coin for a game I don't own?</b> Yes, as on pump.fun. You just can't take its fees. They wait for the real dev.</p>
          <p><b>What if the dev never claims?</b> The fees stay in pump.fun's vault for that wallet. No one else can withdraw them.</p>
          <p><b>Does ARCADES take a cut?</b> No cut of creator fees. pump.fun's normal protocol fees apply to trades.</p>
          <p><b>Is this financial advice?</b> No. Memecoins are extremely risky. Only use money you can lose.</p>

          <h2 id="terms">Terms</h2>
          <p>
            ARCADES is software that builds pump.fun transactions. It isn't affiliated with pump.fun, Valve, itch.io,
            Roblox, GitHub, X, Twitch or Google. Coins aren't endorsed by the games or creators they're launched for
            unless the creator says so. You're responsible for what you launch and trade. Don't impersonate anyone or
            mislead buyers.
          </p>
        </article>
      </div>
    </section>
  );
}
