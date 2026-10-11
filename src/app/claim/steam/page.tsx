import type { Metadata } from "next";
import Link from "next/link";
import { SteamVerify } from "@/components/steam-verify";

export const metadata: Metadata = { title: "Verify a Steam game" };

export default function SteamClaimPage() {
  return (
    <section className="section">
      <div className="wrap">
        <div className="section__head">
          <div>
            <p className="kicker">STEAM PUBLISHERS</p>
            <h2>Verify your Steam game</h2>
          </div>
          <Link href="/claim" className="link silk">← Back to claim</Link>
        </div>
        <SteamVerify />
      </div>
    </section>
  );
}
