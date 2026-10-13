"use client";

import { useEffect, useState } from "react";
import { AccountCard, sessionChanged, useAccounts } from "@/components/claim-panel";
import { ProviderLogo } from "@/components/logo";
import { CARDS, cardForProvider } from "@/lib/cards";
import { REWARDS_ROUND_MINUTES } from "@/lib/env";
import { ACTIVE_PROVIDERS, providerMeta, signInHref, signInLabel } from "@/lib/providers";

const AUTH_ERRORS: Record<string, string> = {
  failed: "Sign-in didn't go through. Try again.",
  missing: "That sign-in isn't configured on this server yet.",
  empty: "That account has no channel or profile we can use.",
  unknown: "Unknown platform.",
};

export function ClaimDashboard({ linked, authError, provider }: { linked?: string; authError?: string; provider?: string }) {
  const { accounts, reload } = useAccounts();
  const [message] = useState<{ kind: "ok" | "err"; text: string } | null>(
    linked
      ? { kind: "ok", text: `${providerMeta(linked).label} verified. Your fee wallet is ready.` }
      : authError
        ? { kind: "err", text: `${provider ? `${providerMeta(provider).label}: ` : ""}${AUTH_ERRORS[authError] ?? AUTH_ERRORS.failed}` }
        : null,
  );

  useEffect(() => {
    if (linked) sessionChanged();
  }, [linked]);

  const connected = new Set((accounts ?? []).map((item) => item.creator.provider));

  return (
    <div className="stack" style={{ gap: "2.5rem" }}>
      {message && <div className={`notice ${message.kind === "ok" ? "notice--ok" : "notice--err"}`}>{message.text}</div>}

      {accounts === null ? (
        <div className="skeleton" style={{ height: 160 }} />
      ) : (
        accounts.length > 0 && (
          <div className="stack" style={{ gap: "1.2rem" }}>
            <p className="kicker" style={{ margin: 0 }}>YOUR ACCOUNTS</p>
            {accounts.map((account) => (
              <AccountCard key={account.creator.key} account={account} onChange={reload} />
            ))}
          </div>
        )
      )}

      <div className="claimgrid">
        <div className="prose">
          <h1>How to claim</h1>
          <p>
            Fees from coins launched for your game, channel or profile go to a wallet ARCADES made only for that account.
            Claiming moves them out of pump.fun and into the Solana wallet you connect.
          </p>
          <div className="facts">
            <h4>The steps</h4>
            <ol>
              <li>Open the coin launched for your account, or continue on the right.</li>
              <li>Continue with the same account the coin is for. Steam games verify with a Steamworks key.</li>
              <li>Claim. The SOL lands in your connected wallet, and a popup links you to it on the explorer.</li>
            </ol>
          </div>
          <h2>What you are claiming</h2>
          <p>
            Every trade pays a creator fee. It collects on pump.fun and is paid into your fee wallet every{" "}
            {REWARDS_ROUND_MINUTES} minutes. The 0.01 SOL launch fee each launcher pays you is already there.
          </p>
          <ul>
            {ACTIVE_PROVIDERS.filter((item) => cardForProvider(item.id)).map((item) => (
              <li key={item.id}>
                {item.label}: 50% to you, 50% buys {CARDS[cardForProvider(item.id)!].name}s for the coin&apos;s holders.
              </li>
            ))}
          </ul>
          <h2>After you claim</h2>
          <p>
            A popup shows where the SOL went with a link to Solscan. Only export the fee wallet&apos;s key if you want that
            wallet inside Phantom, Solflare or Backpack directly.
          </p>
        </div>

        <aside className="panel panel--solid stack sticky">
          <div>
            <span className="label" style={{ margin: 0 }}>Claim</span>
            <p className="dim" style={{ margin: ".3rem 0 0", fontSize: ".85rem" }}>Continue with the account the coin was launched for.</p>
          </div>
          <div className="stack" style={{ gap: ".5rem" }}>
            {ACTIVE_PROVIDERS.map((item) => (
              <a key={item.id} className="btn btn--ghost btn--block continue" href={signInHref(item.id, "/claim")}>
                <ProviderLogo id={item.id} size={16} />
                <span className="grow">{signInLabel(item.id)}</span>
                {connected.has(item.id) && <span className="continue__on">✓</span>}
              </a>
            ))}
          </div>
          <p className="hint" style={{ margin: 0 }}>
            After you connect, your account also shows in the top right. Add as many accounts as you like and disconnect any
            one there.
          </p>
        </aside>
      </div>
    </div>
  );
}
