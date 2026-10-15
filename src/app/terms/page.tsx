import type { Metadata } from "next";
import { CREATOR_LAUNCH_FEE_SOL } from "@/lib/env";

export const metadata: Metadata = { title: "Terms of Service" };

const CONTACT = "contact@usearcades.fun";

export default function TermsPage() {
  return (
    <section className="section">
      <div className="wrap" style={{ maxWidth: 820 }}>
        <article className="prose">
          <h1>Terms of Service</h1>
          <p>Last updated: 12 October 2026</p>
          <p>
            These terms govern your use of ARCADES at{" "}
            <a className="link" href="https://usearcades.fun">https://usearcades.fun</a> (the &quot;Service&quot;). By using
            the Service you agree to them. If you do not agree, do not use the Service.
          </p>

          <h2>1. What ARCADES is</h2>
          <p>
            ARCADES is software that helps you launch coins on pump.fun (Solana) and points each coin&apos;s creator fees to a
            dedicated wallet for a game, developer or content creator. The verified owner of that account can sign in and
            claim the fees. ARCADES is not a bank, broker, exchange or financial adviser, and nothing on the Service is
            financial, investment, legal or tax advice.
          </p>

          <h2>2. Eligibility</h2>
          <p>
            You must be at least 18 and legally allowed to use crypto-asset services where you live. You are responsible
            for complying with your local laws.
          </p>

          <h2>3. Wallets and transactions</h2>
          <ul>
            <li>You connect your own wallet and sign every transaction yourself. We never have access to your wallet&apos;s private keys.</li>
            <li>Blockchain transactions are final and cannot be reversed by us.</li>
            <li>
              Launching costs pump.fun&apos;s network and account fees, a {CREATOR_LAUNCH_FEE_SOL} SOL launch fee paid to the
              creator&apos;s fee wallet, and any dev buy you choose. Trades are subject to pump.fun&apos;s own fees.
            </li>
          </ul>

          <h2>4. Launching coins</h2>
          <p>
            Anyone can launch a coin for a public account, but this does not mean the account owner endorses the coin. You
            must not use names, images or descriptions to impersonate anyone, claim a false endorsement, mislead buyers, or
            infringe anyone&apos;s rights. You are solely responsible for what you launch.
          </p>

          <h2>5. Creator fees and claiming</h2>
          <ul>
            <li>Creator fees can only be claimed by the person who proves ownership of the account through that platform&apos;s official sign-in (or, for Steam, a valid Steamworks publisher key).</li>
            <li>You must not try to claim fees for an account you do not own.</li>
            <li>Unclaimed fees stay in the creator&apos;s wallet and pump.fun vaults. We do not guarantee any amount of fees.</li>
            <li>If you export a fee wallet&apos;s private key, you alone are responsible for keeping it safe.</li>
          </ul>

          <h2>6. Third-party services</h2>
          <p>
            The Service relies on third parties including pump.fun, Solana, wallet providers, and sign-in providers such as
            Valve (Steam), itch.io, Roblox, Epic Games (Fortnite), GitHub, X, Twitch and Google (YouTube). Your use of them is governed by their own
            terms, including the{" "}
            <a className="link" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms of Service</a>. ARCADES is
            not affiliated with or endorsed by any of them.
          </p>

          <h2>7. Prohibited use</h2>
          <p>
            Do not use the Service for fraud, market manipulation, money laundering, sanctions evasion, harassment, or any
            illegal purpose, and do not attack, overload or reverse engineer the Service.
          </p>

          <h2>8. Risks</h2>
          <p>
            Memecoins are extremely volatile and can lose all their value. Smart contracts, blockchains and third-party
            services can fail. Only use money you can afford to lose.
          </p>

          <h2>9. Disclaimer and limitation of liability</h2>
          <p>
            The Service is provided &quot;as is&quot; and &quot;as available&quot; without warranties of any kind. To the
            fullest extent permitted by law, ARCADES is not liable for any lost funds, lost profits, or indirect, incidental
            or consequential damages arising from your use of the Service, coins launched through it, or third-party
            services.
          </p>

          <h2>10. Changes and termination</h2>
          <p>
            We may change these terms or the Service at any time, and we may restrict access to anyone who breaks them.
            Continuing to use the Service after a change means you accept the new terms.
          </p>

          <h2>11. Privacy</h2>
          <p>
            Our <a className="link" href="/privacy">Privacy Policy</a> explains how we handle your information.
          </p>

          <h2>12. Contact</h2>
          <p>
            <a className="link" href={`mailto:${CONTACT}`}>{CONTACT}</a>
          </p>
        </article>
      </div>
    </section>
  );
}
