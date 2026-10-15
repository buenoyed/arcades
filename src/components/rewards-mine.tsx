"use client";

import bs58 from "bs58";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Copy } from "@/components/copy";
import { useWallet } from "@/components/wallet";
import { CARDS, type CardKind } from "@/lib/cards";
import { MIN_HOLDING_TOKENS, REWARDS_ROUND_MINUTES } from "@/lib/env";
import { formatUsd, timeAgo } from "@/lib/format";
import { rewardsMessage } from "@/lib/rewards-message";

type Prize = {
  id: string;
  mint: string;
  symbol: string;
  card: CardKind;
  valueUsd: number;
  product: string;
  status: "pending" | "delivered" | "failed";
  createdAt: string;
  redemption: { code: string | null; pin: string | null; link: string | null; instructions: string | null } | null;
};

type Balance = {
  coins: Array<{ mint: string; symbol: string; tokens: number; odds: number; entrants: number }>;
  wins: number;
};

export function RewardsMine() {
  const wallet = useWallet();
  const [prizes, setPrizes] = useState<Prize[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [balance, setBalance] = useState<Balance | null>(null);

  useEffect(() => {
    setPrizes(null);
    setError(null);
    setBalance(null);
    if (!wallet.address) return;
    let live = true;
    fetch(`/api/rewards?wallet=${wallet.address}`)
      .then((res) => (res.ok ? (res.json() as Promise<Balance>) : null))
      .then((data) => live && setBalance(data))
      .catch(() => null);
    return () => {
      live = false;
    };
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

      {balance && (
        <div>
          <p className="silk dim" style={{ margin: "0 0 .3rem" }}>Your odds in the next draws</p>
          {balance.coins.length === 0 ? (
            <p className="dim" style={{ margin: 0, fontSize: ".85rem" }}>
              You&apos;re not in any draw yet. Hold {MIN_HOLDING_TOKENS.toLocaleString("en-US")}+ tokens of a Steam, Roblox or Fortnite coin
              through one draw ({REWARDS_ROUND_MINUTES} minutes) to enter its next one.
            </p>
          ) : (
            balance.coins.map((coin) => (
              <div key={coin.mint} className="kv">
                <span>
                  <Link href={`/coin/${coin.mint}`}>${coin.symbol}</Link> · {coin.tokens.toLocaleString("en-US")} held
                </span>
                <span>{coin.odds}% of {coin.entrants}</span>
              </div>
            ))
          )}
          {balance.wins > 0 && <div className="kv"><span>Cards won</span><span>{balance.wins}</span></div>}
        </div>
      )}

      {error && <div className="notice notice--err">{error}</div>}

      {prizes !== null &&
        (prizes.length === 0 ? (
          <p className="dim" style={{ margin: 0 }}>
            No cards for this wallet yet. Hold at least {MIN_HOLDING_TOKENS.toLocaleString("en-US")} tokens of any Steam, Roblox or Fortnite coin on ARCADES to enter its draws.
          </p>
        ) : (
          <div className="stack">
            {prizes.map((prize) => (
              <div key={prize.id} className="prize">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <span>
                    <strong>{formatUsd(prize.valueUsd)} {CARDS[prize.card].name}</strong>{" "}
                    <span className="dim">
                      from <Link href={`/coin/${prize.mint}`}>${prize.symbol}</Link> · {timeAgo(prize.createdAt)}
                    </span>
                  </span>
                  {prize.status === "delivered" ? (
                    <span className="tag tag--ok">Ready</span>
                  ) : prize.status === "pending" ? (
                    <span className="tag">Buying card…</span>
                  ) : (
                    <span className="tag">Order failed, refunded to the coin&apos;s prize money</span>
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
                      <a href={CARDS[prize.card].redeemUrl} target="_blank" rel="noreferrer" className="btn btn--sm">{CARDS[prize.card].redeemLabel}</a>
                      <span className="hint" style={{ margin: 0 }}>
                        {prize.redemption.instructions || CARDS[prize.card].redeemHint}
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
