import type { Metadata } from "next";
import Link from "next/link";
import { Markets } from "@/components/markets";

export const metadata: Metadata = { title: "Markets" };

export default function MarketsPage() {
  return (
    <section className="section">
      <div className="wrap">
        <div className="section__head">
          <div>
            <p className="kicker">MARKETS</p>
            <h2>Every coin funding a game</h2>
          </div>
          <Link href="/launch" className="btn btn--sm">Launch a coin</Link>
        </div>
        <Markets />
      </div>
    </section>
  );
}
