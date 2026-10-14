import type { Metadata } from "next";
import Link from "next/link";
import { RobloxVerify } from "@/components/roblox-verify";
import { safeNext } from "@/lib/oauth";

export const metadata: Metadata = { title: "Verify a Roblox account" };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function RobloxClaimPage({ searchParams }: Props) {
  const next = safeNext((await searchParams).next);
  return (
    <section className="section">
      <div className="wrap">
        <div className="section__head">
          <div>
            <p className="kicker">ROBLOX CREATORS</p>
            <h2>Verify your Roblox account</h2>
          </div>
          <Link href={next} className="link silk">← Back</Link>
        </div>
        <RobloxVerify next={next} />
      </div>
    </section>
  );
}
