import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy Policy" };

const CONTACT = "contact@usearcades.fun";

export default function PrivacyPage() {
  return (
    <section className="section">
      <div className="wrap" style={{ maxWidth: 820 }}>
        <article className="prose">
          <h1>Privacy Policy</h1>
          <p>Last updated: 12 October 2026</p>
          <p>
            This policy explains what information ARCADES (&quot;ARCADES&quot;, &quot;we&quot;, &quot;us&quot;), available at{" "}
            <a className="link" href="https://usearcades.fun">https://usearcades.fun</a>, collects, how we use it, and the
            choices you have. ARCADES is a launchpad that lets people launch coins on pump.fun (Solana) whose creator fees
            are reserved for a game, developer or content creator, who can later verify their account and claim those fees.
          </p>

          <h2>1. Information we collect</h2>
          <h3>Information you give us when launching a coin</h3>
          <ul>
            <li>The coin&apos;s name, ticker, description, image and any optional social links (X, Telegram, website).</li>
            <li>The public address of the Solana wallet you connect and the transactions you sign.</li>
            <li>The public account you choose to receive the coin&apos;s creator fees (for example a Steam game, a GitHub user or a YouTube channel).</li>
          </ul>
          <h3>Information from sign-in providers</h3>
          <p>
            When you sign in with Steam, GitHub, X, Twitch, Google (YouTube), Roblox, Epic Games or itch.io to prove you own an account, we
            receive only basic public profile information from that provider:
          </p>
          <ul>
            <li>your account or channel ID,</li>
            <li>your username or handle and display name,</li>
            <li>your profile picture URL and public profile link.</li>
          </ul>
          <p>
            We do not request or receive your email address, password, contacts, private messages, watch history, or any
            permission to post, upload or change anything on your account.
          </p>
          <h3>Steam publisher keys</h3>
          <p>
            Steam developers may paste a Steamworks Web API publisher key to prove they own a game. The key is sent directly
            to Valve&apos;s Steam partner API to check ownership and is never stored or logged.
          </p>
          <h3>Technical information</h3>
          <p>
            We set one essential, encrypted, HTTP-only cookie (<code>arcades_session</code>) that remembers which accounts
            you have verified for up to 30 days. Our hosting provider may keep standard server logs (such as IP address and
            request time) for security and reliability. We do not use advertising or analytics trackers.
          </p>

          <h2>2. Google user data (YouTube)</h2>
          <p>
            If you choose &quot;Sign in with YouTube&quot;, ARCADES requests the read-only scope{" "}
            <code>https://www.googleapis.com/auth/youtube.readonly</code>. We use it for one purpose only: to call the
            YouTube Data API once, at sign-in, to read the ID, title, handle and thumbnail of the YouTube channel(s) you own,
            so we can confirm you are the owner of the channel a coin was launched for.
          </p>
          <ul>
            <li>The Google access token is used immediately for that single request and is then discarded. We do not store it and we do not request offline access or refresh tokens.</li>
            <li>We keep only the channel ID, title, handle, thumbnail URL and channel link, so we can show your verified channel and let you claim its fees.</li>
            <li>We do not use Google user data for advertising, we do not sell it, and we do not transfer it to anyone except as needed to provide this feature, to comply with law, or as part of a merger or acquisition with notice to you.</li>
            <li>We do not use Google user data to develop, improve or train generalised artificial intelligence or machine learning models.</li>
            <li>No human reads your Google user data unless you ask us to (for support), it is needed for security or abuse investigation, or the law requires it.</li>
          </ul>
          <p>
            ARCADES&apos; use and transfer of information received from Google APIs adheres to the{" "}
            <a className="link" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements. YouTube data is also handled in line with the{" "}
            <a className="link" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms of Service</a> and the{" "}
            <a className="link" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google Privacy Policy</a>. You can
            revoke ARCADES&apos; access at any time from{" "}
            <a className="link" href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>.
          </p>

          <h2>3. How we use information</h2>
          <ul>
            <li>To build the pump.fun launch and claim transactions you ask for.</li>
            <li>To link each creator account to its own dedicated Solana fee wallet.</li>
            <li>To verify that the person claiming fees really owns the creator account.</li>
            <li>To show coins, creators and claim history on the site.</li>
            <li>To keep the service secure and prevent abuse.</li>
          </ul>

          <h2>4. Public blockchain data</h2>
          <p>
            Coins, wallet addresses, launches, trades and claims are recorded on the Solana blockchain, which is public and
            permanent. We cannot change or delete on-chain data.
          </p>

          <h2>5. Creator fee wallets</h2>
          <p>
            For each creator account we generate a dedicated Solana wallet. Its private key is encrypted with AES-256-GCM
            using a server key that never leaves our servers, and it is only used to sign claims requested by the verified
            owner, or exported to them after a fresh sign-in.
          </p>
          <h3>Holder rewards</h3>
          <p>
            To share holder rewards we read public token balances from the blockchain, keep each wallet&apos;s reward
            balance, and publish the wallet address and value of each gift card sent. Gift cards are bought from Cryptorefills with SOL; we send
            Cryptorefills only the order and our own email, never your identity. The gift card code is stored encrypted and shown only to the
            winning wallet after it signs a free message that proves ownership. That signature is checked once and not
            stored.
          </p>

          <h2>6. Sharing</h2>
          <p>We do not sell personal information. We share information only with:</p>
          <ul>
            <li>the sign-in provider you choose, as part of its official login;</li>
            <li>Solana RPC providers and pump.fun, to send transactions and upload coin metadata to IPFS (which is public);</li>
            <li>Cryptorefills, to buy the Steam, Roblox and Fortnite gift cards given to holders;</li>
            <li>our hosting provider, which stores the service&apos;s data on our behalf;</li>
            <li>authorities, if required by law.</li>
          </ul>

          <h2>7. Retention and deletion</h2>
          <p>
            We keep creator and coin records for as long as the coin exists so fees can be claimed. You can sign out at any
            time to clear the session cookie. To ask us to delete the profile information we hold for your account
            (username, display name, picture), email{" "}
            <a className="link" href={`mailto:${CONTACT}`}>{CONTACT}</a>. We will delete it within 30 days, except data on the
            public blockchain and the minimum needed to keep fees claimable.
          </p>

          <h2>8. Security</h2>
          <p>
            We use HTTPS, encrypted cookies and encrypted key storage. No system is perfectly secure, so we cannot guarantee
            absolute security.
          </p>

          <h2>9. Children</h2>
          <p>ARCADES is not intended for anyone under 18, and we do not knowingly collect their information.</p>

          <h2>10. Changes</h2>
          <p>We may update this policy. We will change the &quot;Last updated&quot; date above when we do.</p>

          <h2>11. Contact</h2>
          <p>
            Questions or requests: <a className="link" href={`mailto:${CONTACT}`}>{CONTACT}</a>
          </p>
        </article>
      </div>
    </section>
  );
}
