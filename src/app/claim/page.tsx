import type { Metadata } from "next";
import { ClaimDashboard } from "@/components/claim-dashboard";

export const metadata: Metadata = { title: "Claim creator fees" };

type Props = { searchParams: Promise<{ linked?: string; auth?: string; provider?: string }> };

export default async function ClaimPage({ searchParams }: Props) {
  const query = await searchParams;
  return (
    <section className="section">
      <div className="wrap">
        <p className="kicker">FOR DEVS & CREATORS</p>
        <ClaimDashboard linked={query.linked} authError={query.auth} provider={query.provider} />
      </div>
    </section>
  );
}
