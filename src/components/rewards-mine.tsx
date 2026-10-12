"use client";

import bs58 from "bs58";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Copy } from "@/components/copy";
import { useWallet } from "@/components/wallet";
import { formatUsd, timeAgo } from "@/lib/format";
import { rewardsMessage } from "@/lib/rewards-message";

type Prize = {
  id: string;
  mint: string;
  symbol: string;
  valueUsd: number;
  product: string;
  status: "pending" | "delivered" | "failed";
  createdAt: string;
  redemption: { code: string | null; pin: string | null; link: string | null; instructions: string | null } | null;
};

const REDEEM_URL = "https://store.steampowered.com/account/redeemwalletcode";

export function RewardsMine() {
  const wallet = useWallet();
  const [prizes, setPrizes] = useState<Prize[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPrizes(null);
    setError(null);
  }, [wallet.address]);

  async function unlock() {
    if (!wallet.address) {
      wallet.connect();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const message = rewardsMessage(wallet.address, new Date().toISOString());
      const signature = bs58.encode(await wallet.signMessage(message));
      const res = await fetch("/api/rewards/mine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: wallet.address, message, signature }),
      });
      const data = (await res.json().catch(() => ({}))) as { prizes?: Prize[]; error?: string };
      if (!res.ok || !data.prizes) throw new Error(data.error || "Couldn't load your prizes.");
      setPrizes(data.prizes);
    } catch (err) {
      const text = err instanceof Error ? err.message : "Couldn't load your prizes.";
      setError(/reject|denied|cancel/i.test(text) ? "You cancelled the signature." : text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="acct">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <p className="kicker" style={{ margin: 0 }}>YOUR PRIZES</p>
          <p className="hint">
            Sign a message with your wallet to prove it&apos;s yours. It&apos;s free and doesn&apos;t send a transaction.
          </p>
        </div>
        {prizes === null && (
          <button className="btn" disabled={busy} onClick={unlock}>
            {busy ? <span className="spin" /> : null}
            {wallet.address ? "Sign to view my prizes" : "Connect wallet"}
          </button>
        )}
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      {prizes !== null &&
        (prizes.length === 0 ? (
          <p className="dim" style={{ margin: 0 }}>
            No prizes for this wallet yet. Hold at least 100,000 tokens of any ARCADES coin to enter every draw.
          </p>
        ) : (
          <div className="stack">
            {prizes.map((prize) => (
              <div key={prize.id} className="prize">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <span>
                    <strong>{formatUsd(prize.valueUsd)} Steam gift card</strong>{" "}
                    <span className="dim">
                      from <Link href={`/coin/${prize.mint}`}>${prize.symbol}</Link> · {timeAgo(prize.createdAt)}
                    </span>
                  </span>
                  {prize.status === "delivered" ? (
                    <span className="tag tag--ok">Ready</span>
                  ) : prize.status === "pending" ? (
                    <span className="tag">Buying card…</span>
                  ) : (
                    <span className="tag">Order failed, refunded to the pool</span>
                  )}
                </div>
                {prize.redemption && (
                  <>
                    {prize.redemption.code && (
                      <div className="row">
                        <span className="prize__code">{prize.redemption.code}</span>
                        <Copy value={prize.redemption.code} label="Copy" />
                      </div>
                    )}
                    {prize.redemption.pin && <div className="kv"><span>PIN</span><span>{prize.redemption.pin}</span></div>}
                    {prize.redemption.link && (
                      <a href={prize.redemption.link} target="_blank" rel="noreferrer" className="btn btn--ghost btn--sm">
                        Open card link
                      </a>
                    )}
                    <div className="row">
                      <a href={REDEEM_URL} target="_blank" rel="noreferrer" className="btn btn--sm">Redeem on Steam</a>
                      <span className="hint" style={{ margin: 0 }}>
                        {prize.redemption.instructions || "Paste the code into Steam's Redeem a Steam Gift Card page."}
                      </span>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}
