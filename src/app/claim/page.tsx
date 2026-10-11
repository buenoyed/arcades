import type { Metadata } from "next";
import { ClaimDashboard } from "@/components/claim-dashboard";

export const metadata: Metadata = { title: "Claim creator fees" };

type Props = { searchParams: Promise<{ linked?: string; auth?: string; provider?: string }> };

export default async function ClaimPage({ searchParams }: Props) {
  const query = await searchParams;
  return (
    <section className="section">
      <div className="wrap">
        <div className="section__head">
          <div>
            <p className="kicker">FOR DEVS & CREATORS</p>
            <h2>Claim your creator fees</h2>
          </div>
        </div>
        <p className="dim" style={{ maxWidth: "70ch", marginTop: "-.5rem", marginBottom: "2rem" }}>
          When someone launches a coin for your game, channel or profile, pump.fun pays its creator fees into a wallet
          made only for you. Sign in with the official platform account to see what's waiting, then claim it to any Solana wallet.
        </p>
        <ClaimDashboard linked={query.linked} authError={query.auth} provider={query.provider} />
      </div>
    </section>
  );
}
