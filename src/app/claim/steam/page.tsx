import type { Metadata } from "next";
import Link from "next/link";
import { SteamVerify } from "@/components/steam-verify";
import { safeNext } from "@/lib/oauth";

export const metadata: Metadata = { title: "Verify a Steam game" };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function SteamClaimPage({ searchParams }: Props) {
  const next = safeNext((await searchParams).next);
  return (
    <section className="section">
      <div className="wrap">
        <div className="section__head">
          <div>
            <p className="kicker">STEAM PUBLISHERS</p>
            <h2>Verify your Steam game</h2>
          </div>
          <Link href={next} className="link silk">← Back</Link>
        </div>
        <SteamVerify next={next} />
      </div>
    </section>
  );
}
