"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Copy } from "@/components/copy";
import { useWallet } from "@/components/wallet";
import { creatorName, creatorPath, formatSol } from "@/lib/format";
import { PROVIDERS, providerMeta } from "@/lib/providers";
import { ProviderLogo } from "@/components/logo";

type Account = {
  creator: {
    key: string;
    provider: string;
    providerId: string;
    handle: string;
    displayName: string | null;
    avatar: string | null;
    url: string;
    walletAddress: string;
    verified: boolean;
  };
  balances: {
    curveLamports: number;
    ammLamports: number;
    walletLamports: number;
    claimableLamports: number;
    pendingSplitLamports: number;
  } | null;
  coins: Array<{ mint: string; name: string; symbol: string; image: string | null }>;
  claimedLamports: number;
};

const AUTH_ERRORS: Record<string, string> = {
  failed: "Sign-in didn't go through. Try again.",
  missing: "That sign-in isn't configured on this server yet.",
  empty: "That account has no channel or profile we can use.",
  unknown: "Unknown platform.",
};

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok && data.error) throw new Error(data.error);
  return data;
}

export function ClaimDashboard({ linked, authError, provider }: { linked?: string; authError?: string; provider?: string }) {
  const wallet = useWallet();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(
    linked
      ? { kind: "ok", text: `${providerMeta(linked).label} verified. Your fee wallet is ready.` }
      : authError
        ? { kind: "err", text: `${provider ? `${providerMeta(provider).label}: ` : ""}${AUTH_ERRORS[authError] ?? AUTH_ERRORS.failed}` }
        : null,
  );
  const [withdrawFor, setWithdrawFor] = useState<Account | null>(null);
  const [revealFor, setRevealFor] = useState<Account | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/me").catch(() => null);
    const data = res ? ((await res.json()) as { accounts?: Account[] }) : null;
    setAccounts(data?.accounts ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function claim(account: Account) {
    setMessage(null);
    if (!wallet.address) {
      wallet.connect();
      return;
    }
    setBusy(account.creator.key);
    try {
      const prepared = await post<{ transaction?: string; payoutLamports?: number; error?: string }>("/api/claim/prepare", {
        key: account.creator.key,
        destination: wallet.address,
      });
      if (!prepared.transaction) throw new Error(prepared.error || "Nothing to claim yet.");
      const signature = await wallet.send(prepared.transaction);
      await post("/api/claim/confirm", {
        key: account.creator.key,
        signature,
        destination: wallet.address,
        lamports: prepared.payoutLamports ?? 0,
      });
      setMessage({ kind: "ok", text: `Claimed ${formatSol(prepared.payoutLamports ?? 0)} to your wallet.` });
      await load();
    } catch (error) {
      const text = error instanceof Error ? error.message : "Claim failed.";
      setMessage({ kind: "err", text: /reject|denied|cancel/i.test(text) ? "You cancelled the transaction." : text });
    } finally {
      setBusy(null);
    }
  }

  async function signOut(account: Account) {
    await post("/api/auth/logout", { key: account.creator.key });
    await load();
  }

  const connectedProviders = new Set((accounts ?? []).map((item) => item.creator.provider));

  return (
    <div className="stack" style={{ gap: "2rem" }}>
      {message && <div className={`notice ${message.kind === "ok" ? "notice--ok" : "notice--err"}`}>{message.text}</div>}

      {accounts === null ? (
        <div className="skeleton" style={{ height: 160 }} />
      ) : accounts.length > 0 ? (
        <div className="stack" style={{ gap: "1.2rem" }}>
          {accounts.map((account) => {
            const meta = providerMeta(account.creator.provider);
            const waiting = account.balances?.claimableLamports ?? 0;
            return (
              <div key={account.creator.key} className="acct">
                <div className="acct__head">
                  {account.creator.avatar ? <img className="avatar avatar--lg" src={account.creator.avatar} alt="" /> : <span className="avatar avatar--lg" />}
                  <div className="grow">
                    <p className="kicker row" style={{ margin: 0, gap: ".4rem" }}><ProviderLogo id={meta.id} size={14} /> {meta.label.toUpperCase()}</p>
                    <Link href={creatorPath(account.creator)} className="px" style={{ fontSize: ".85rem", lineHeight: 1.6 }}>
                      {creatorName(account.creator)}
                    </Link>
                    <div className="row" style={{ marginTop: ".4rem" }}>
                      <span className="tag tag--ok">Verified</span>
                      <Copy value={account.creator.walletAddress} label="Fee wallet" />
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="silk dim">Ready to claim</div>
                    <div className="big">{formatSol(waiting)}</div>
                    <div className="dim" style={{ fontSize: ".78rem" }}>Claimed so far: {formatSol(account.claimedLamports)}</div>
                  </div>
                </div>

                {account.balances && (
                  <div className="two">
                    <div>
                      <div className="kv"><span>Bonding-curve fees</span><span>{formatSol(account.balances.curveLamports)}</span></div>
                      <div className="kv"><span>PumpSwap fees (after graduation)</span><span>{formatSol(account.balances.ammLamports)}</span></div>
                      <div className="kv"><span>In your fee wallet</span><span>{formatSol(account.balances.walletLamports)}</span></div>
                      <div className="kv"><span>Arriving at the next payout (≤10 min)</span><span>{formatSol(account.balances.pendingSplitLamports)}</span></div>
                    </div>
                    <div>
                      <div className="kv"><span>Coins paying you</span><span>{account.coins.length}</span></div>
                      <div className="row" style={{ marginTop: ".5rem" }}>
                        {account.coins.slice(0, 6).map((coin) => (
                          <Link key={coin.mint} href={`/coin/${coin.mint}`} className="tag">${coin.symbol}</Link>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="row">
                  <button className="btn" disabled={busy === account.creator.key} onClick={() => claim(account)}>
                    {busy === account.creator.key ? <span className="spin" /> : null}
                    {wallet.address ? "Claim to my wallet" : "Connect wallet to claim"}
                  </button>
                  <button className="btn btn--ghost" onClick={() => setWithdrawFor(account)}>Send to address</button>
                  <button className="btn btn--ghost" onClick={() => setRevealFor(account)}>Export key</button>
                  <button className="btn btn--sm btn--ghost" style={{ marginLeft: "auto" }} onClick={() => signOut(account)}>Sign out</button>
                </div>
                <p className="hint" style={{ margin: 0 }}>
                  You get 50% of every coin&apos;s creator fees. They land in your fee wallet every 10 minutes and stay there
                  until you claim. Claiming pays everything to your connected wallet in one transaction; your wallet pays
                  the network fee. About 0.00089 SOL always stays in the fee wallet as Solana&apos;s rent reserve.
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="empty">
          <p className="px" style={{ fontSize: ".7rem" }}>NO ACCOUNTS CONNECTED</p>
          <p>Sign in below with the account a coin was launched for.</p>
        </div>
      )}

      <div>
        <div className="section__head" style={{ marginBottom: "1rem" }}>
          <h2>{accounts?.length ? "Add another account" : "Prove it's you"}</h2>
        </div>
        <div className="providers">
          {PROVIDERS.map((item) => (
            <div className="prov" key={item.id}>
              <h3 className="row" style={{ gap: ".55rem" }}><ProviderLogo id={item.id} size={22} /> {item.label}</h3>
              <p>{item.proof}</p>
              <a className="btn btn--sm" href={item.id === "steam" ? "/claim/steam" : `/api/auth/${item.id}?next=/claim`}>
                {connectedProviders.has(item.id)
                  ? "Add another"
                  : item.id === "steam"
                    ? "Verify a game"
                    : item.id === "steamuser"
                      ? "Sign in through Steam"
                      : `Sign in with ${item.label}`}
              </a>
            </div>
          ))}
        </div>
      </div>

      {withdrawFor && <WithdrawModal account={withdrawFor} onClose={() => setWithdrawFor(null)} onDone={load} defaultTo={wallet.address ?? ""} />}
      {revealFor && <RevealModal account={revealFor} onClose={() => setRevealFor(null)} />}
    </div>
  );
}

function WithdrawModal({ account, onClose, onDone, defaultTo }: { account: Account; onClose: () => void; onDone: () => void; defaultTo: string }) {
  const [to, setTo] = useState(defaultTo);
  const [state, setState] = useState<{ busy: boolean; error?: string; ok?: string }>({ busy: false });
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal stack" onClick={(event) => event.stopPropagation()}>
        <h3>Send fee wallet balance</h3>
        <p className="dim" style={{ margin: 0, fontSize: ".85rem" }}>
          Sends the SOL already sitting in {creatorName(account.creator)}'s fee wallet ({formatSol(account.balances?.walletLamports ?? 0)}) to any
          address. The fee wallet pays the network fee. To pull new fees from pump.fun first, use Claim.
        </p>
        <input className="input mono" value={to} onChange={(event) => setTo(event.target.value.trim())} placeholder="Solana address" />
        {state.error && <div className="notice notice--err">{state.error}</div>}
        {state.ok && <div className="notice notice--ok">{state.ok}</div>}
        <div className="row">
          <button
            className="btn"
            disabled={state.busy || !to}
            onClick={async () => {
              setState({ busy: true });
              try {
                const res = await post<{ ok?: boolean; lamports?: number; error?: string }>("/api/creator/withdraw", { key: account.creator.key, destination: to });
                if (!res.ok) throw new Error(res.error || "Withdraw failed.");
                setState({ busy: false, ok: `Sent ${formatSol(res.lamports ?? 0)}.` });
                onDone();
              } catch (error) {
                setState({ busy: false, error: error instanceof Error ? error.message : "Withdraw failed." });
              }
            }}
          >
            {state.busy ? <span className="spin" /> : null} Send
          </button>
          <button className="btn btn--ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

function RevealModal({ account, onClose }: { account: Account; onClose: () => void }) {
  const [agree, setAgree] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal stack" onClick={(event) => event.stopPropagation()}>
        <h3>Export fee wallet key</h3>
        <p className="dim" style={{ margin: 0, fontSize: ".85rem" }}>
          This is the private key of {creatorName(account.creator)}'s fee wallet. Import it into Phantom, Solflare or Backpack to control the
          wallet directly. Anyone with this key can take the funds, so never share it or paste it into a website.
        </p>
        {secret ? (
          <>
            <div className="secret mono">{secret}</div>
            <button className="btn btn--ghost" onClick={() => navigator.clipboard.writeText(secret)}>Copy key</button>
          </>
        ) : (
          <>
            <label className="row" style={{ fontSize: ".85rem", flexWrap: "nowrap", alignItems: "flex-start" }}>
              <input type="checkbox" checked={agree} onChange={(event) => setAgree(event.target.checked)} />
              <span>I understand that anyone with this key controls the wallet.</span>
            </label>
            {error && <div className="notice notice--err">{error}</div>}
            <button
              className="btn"
              disabled={!agree}
              onClick={async () => {
                try {
                  const res = await post<{ secretKey?: string; error?: string }>("/api/creator/reveal-key", { key: account.creator.key, confirmed: true });
                  if (!res.secretKey) throw new Error(res.error || "Could not export the key.");
                  setSecret(res.secretKey);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not export the key.");
                }
              }}
            >
              Reveal key
            </button>
          </>
        )}
        <button className="btn btn--ghost" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
