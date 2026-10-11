import type { Metadata } from "next";
import { LaunchForm } from "@/components/launch-form";

export const metadata: Metadata = { title: "Launch a coin" };

export default function LaunchPage() {
  return (
    <section className="section">
      <div className="wrap">
        <div className="section__head">
          <div>
            <p className="kicker">LAUNCH</p>
            <h2>Launch a coin for a game</h2>
          </div>
        </div>
        <LaunchForm />
      </div>
    </section>
  );
}
