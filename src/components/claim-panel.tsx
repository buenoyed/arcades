"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Copy } from "@/components/copy";
import { ProviderLogo } from "@/components/logo";
import { useWallet } from "@/components/wallet";
import { CARDS, splitText, type CardKind } from "@/lib/cards";
import { REWARDS_ROUND_MINUTES } from "@/lib/env";
import { creatorName, creatorPath, formatSol, shortAddress, timeAgo } from "@/lib/format";
import { providerMeta, signInHref, signInLabel } from "@/lib/providers";

export type Account = {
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
  card: CardKind | null;
  balances: {
    curveLamports: number;
    ammLamports: number;
    walletLamports: number;
    claimableLamports: number;
    pendingSplitLamports: number;
  } | null;
  coins: Array<{ mint: string; name: string; symbol: string; image: string | null }>;
  claimedLamports: number;
  claims: Array<{ id: string; kind: "claim" | "withdraw"; destination: string; lamports: string; signature: string; createdAt: string }>;
};

/** Below this there's nothing worth a transaction. */
const DUST_LAMPORTS = 5_000;

const solscan = (path: string) => `https://solscan.io/${path}`;

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok && data.error) throw new Error(data.error);
  return data;
}

/** Tells the header's account menu to refresh. */
export function sessionChanged() {
  window.dispatchEvent(new Event("arcades:session"));
}

export function useAccounts() {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const load = useCallback(async () => {
    const res = await fetch("/api/me", { cache: "no-store" }).catch(() => null);
    const data = res ? ((await res.json().catch(() => ({}))) as { accounts?: Account[] }) : null;
    setAccounts(data?.accounts ?? []);
  }, []);
  useEffect(() => {
    load();
    window.addEventListener("arcades:session", load);
    return () => window.removeEventListener("arcades:session", load);
  }, [load]);
  return { accounts, reload: load };
}

type Claimed = { lamports: number; signature: string; destination: string; feeWallet: string };

export function AccountCard({ account, onChange, compact = false }: { account: Account; onChange: () => void; compact?: boolean }) {
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimed, setClaimed] = useState<Claimed | null>(null);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false);
  const { creator, balances } = account;
  const meta = providerMeta(creator.provider);
  const ready = balances?.claimableLamports ?? 0;
  const arriving = balances?.pendingSplitLamports ?? 0;
  const canClaim = ready > DUST_LAMPORTS;

  async function claim() {
    setError(null);
    if (!wallet.address) {
      wallet.connect();
      return;
    }
    const destination = wallet.address;
    setBusy(true);
    try {
      const prepared = await post<{ transaction?: string; payoutLamports?: number; error?: string }>("/api/claim/prepare", {
        key: creator.key,
        destination,
      });
      if (!prepared.transaction) throw new Error(prepared.error || "Nothing to claim yet.");
      const signature = await wallet.send(prepared.transaction);
      await post("/api/claim/confirm", { key: creator.key, signature, destination, lamports: prepared.payoutLamports ?? 0 });
      setClaimed({ lamports: prepared.payoutLamports ?? 0, signature, destination, feeWallet: creator.walletAddress });
      onChange();
    } catch (err) {
      const text = err instanceof Error ? err.message : "Claim failed.";
      setError(/reject|denied|cancel/i.test(text) ? "You cancelled the transaction." : text);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    await post("/api/auth/logout", { key: creator.key });
    sessionChanged();
    onChange();
  }

  const claimButton = (
    <button className={compact ? "btn btn--block" : "btn"} disabled={busy || (Boolean(wallet.address) && !canClaim)} onClick={claim}>
      {busy ? <span className="spin" /> : null}
      {!wallet.address ? "Connect wallet to claim" : canClaim ? `Claim ${formatSol(ready)}` : "Nothing to claim yet"}
    </button>
  );
  const modals = (
    <>
      {claimed && <ClaimedModal claimed={claimed} onClose={() => setClaimed(null)} />}
      {withdrawOpen && <WithdrawModal account={account} onClose={() => setWithdrawOpen(false)} onDone={onChange} defaultTo={wallet.address ?? ""} />}
      {revealOpen && <RevealModal account={account} onClose={() => setRevealOpen(false)} />}
    </>
  );

  if (compact) {
    return (
      <div className="acct acct--compact">
        <div className="acct__who">
          {creator.avatar ? <img className="avatar" src={creator.avatar} alt="" /> : <span className="avatar" />}
          <div style={{ minWidth: 0 }}>
            <Link href={creatorPath(creator)} className="acct__name">{creatorName(creator)}</Link>
            <span className="dim row" style={{ fontSize: ".75rem", gap: ".3rem" }}>
              <ProviderLogo id={meta.id} size={11} /> {meta.label} · <span className="up">Verified</span>
            </span>
          </div>
        </div>
        <div>
          <div className="silk dim" style={{ fontSize: ".8rem" }}>Ready to claim</div>
          <div className="big">{balances ? formatSol(ready) : "—"}</div>
          {arriving > 0 && <div className="dim" style={{ fontSize: ".78rem" }}>+ {formatSol(arriving)} at the next payout (≤{REWARDS_ROUND_MINUTES} min)</div>}
        </div>
        <div>
          <div className="kv"><span>In your fee wallet</span><span>{formatSol(balances?.walletLamports ?? 0)}</span></div>
          <div className="kv"><span>Claimed so far</span><span>{formatSol(account.claimedLamports)}</span></div>
          <div className="kv"><span>Fee wallet</span><Copy value={creator.walletAddress} /></div>
        </div>
        {error && <div className="notice notice--err">{error}</div>}
        {claimButton}
        <div className="row" style={{ gap: ".5rem" }}>
          <button className="btn btn--sm btn--ghost" onClick={() => setWithdrawOpen(true)}>Send to address</button>
          <button className="btn btn--sm btn--ghost" onClick={() => setRevealOpen(true)}>Export key</button>
          <button className="link silk acct__out" onClick={disconnect}>Disconnect</button>
        </div>
        <p className="hint" style={{ margin: 0 }}>
          Claiming sends everything to your connected wallet. About 0.00089 SOL stays in the fee wallet as rent.{" "}
          <Link className="link" href="/claim">Full breakdown →</Link>
        </p>
        {modals}
      </div>
    );
  }

  return (
    <div className="acct">
      <div className="acct__head">
        {creator.avatar ? <img className="avatar avatar--lg" src={creator.avatar} alt="" /> : <span className="avatar avatar--lg" />}
        <div className="grow" style={{ minWidth: 0 }}>
          <p className="kicker row" style={{ margin: 0, gap: ".4rem" }}>
            <ProviderLogo id={meta.id} size={14} /> {meta.label.toUpperCase()} · {meta.kind.toUpperCase()}
          </p>
          <Link href={creatorPath(creator)} className="px" style={{ fontSize: ".85rem", lineHeight: 1.6 }}>
            {creatorName(creator)}
          </Link>
          <div className="row" style={{ marginTop: ".4rem" }}>
            <span className="tag tag--ok">Verified</span>
            <Copy value={creator.walletAddress} label="Fee wallet" />
            <a className="link silk" style={{ fontSize: ".8rem" }} href={solscan(`account/${creator.walletAddress}`)} target="_blank" rel="noreferrer">
              Explorer →
            </a>
          </div>
        </div>
        <div className="acct__amt">
          <div className="silk dim">Ready to claim</div>
          <div className="big">{balances ? formatSol(ready) : "—"}</div>
          {arriving > 0 && <div className="dim" style={{ fontSize: ".78rem" }}>+ {formatSol(arriving)} at the next payout</div>}
          <div className="dim" style={{ fontSize: ".78rem" }}>Claimed so far: {formatSol(account.claimedLamports)}</div>
        </div>
      </div>

      {balances && (
        <div className="two">
          <div>
            <div className="kv"><span>Bonding-curve fees</span><span>{formatSol(balances.curveLamports)}</span></div>
            <div className="kv"><span>PumpSwap fees (after graduation)</span><span>{formatSol(balances.ammLamports)}</span></div>
            <div className="kv"><span>In your fee wallet</span><span>{formatSol(balances.walletLamports)}</span></div>
            <div className="kv"><span>Arriving at the next payout (≤{REWARDS_ROUND_MINUTES} min)</span><span>{formatSol(arriving)}</span></div>
          </div>
          <div>
            <div className="kv"><span>Your fee split</span><span style={{ whiteSpace: "normal", textAlign: "right" }}>{splitText(account.card)}</span></div>
            <div className="kv"><span>Coins paying you</span><span>{account.coins.length}</span></div>
            <div className="row" style={{ marginTop: ".5rem" }}>
              {account.coins.slice(0, 8).map((coin) => (
                <Link key={coin.mint} href={`/coin/${coin.mint}`} className="tag">${coin.symbol}</Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {error && <div className="notice notice--err">{error}</div>}

      <div className="row">
        {claimButton}
        <button className="btn btn--ghost" onClick={() => setWithdrawOpen(true)}>Send to address</button>
        <button className="btn btn--ghost" onClick={() => setRevealOpen(true)}>Export key</button>
        <button className="btn btn--sm btn--ghost" style={{ marginLeft: "auto" }} onClick={disconnect}>Disconnect</button>
      </div>

      {account.claims.length > 0 && (
        <div>
          <p className="silk dim" style={{ margin: "0 0 .3rem" }}>Recent claims</p>
          {account.claims.slice(0, 5).map((item) => (
            <div key={item.id} className="kv">
              <span>
                {item.kind === "claim" ? "Claimed" : "Sent"} to {shortAddress(item.destination)} · {timeAgo(item.createdAt)}
              </span>
              <a className="link" href={solscan(`tx/${item.signature}`)} target="_blank" rel="noreferrer">
                {formatSol(Number(item.lamports))} →
              </a>
            </div>
          ))}
        </div>
      )}

      <p className="hint" style={{ margin: 0 }}>
        {account.card
          ? `You get 50% of your coins' creator fees; the other 50% buys ${CARDS[account.card].name}s for holders.`
          : "You get 100% of your coins' creator fees."}{" "}
        They land in your fee wallet every {REWARDS_ROUND_MINUTES} minutes and wait there until you claim. Claiming pays
        everything to your connected wallet in one transaction, and your wallet pays the network fee. About 0.00089 SOL always
        stays in the fee wallet as Solana&apos;s rent reserve.
      </p>

      {modals}
    </div>
  );
}

function ClaimedModal({ claimed, onClose }: { claimed: Claimed; onClose: () => void }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal stack" onClick={(event) => event.stopPropagation()}>
        <h3>Claimed {formatSol(claimed.lamports)}</h3>
        <p className="dim" style={{ margin: 0, fontSize: ".85rem" }}>
          Your fees moved out of pump.fun, through your fee wallet, and into your connected wallet. The explorer is the
          easiest way to see them.
        </p>
        <div>
          <div className="kv"><span>Sent to</span><Copy value={claimed.destination} /></div>
          <div className="kv"><span>Fee wallet</span><Copy value={claimed.feeWallet} /></div>
          <div className="kv"><span>Transaction</span><Copy value={claimed.signature} /></div>
        </div>
        <div className="row">
          <a className="btn" href={solscan(`tx/${claimed.signature}`)} target="_blank" rel="noreferrer">View on Solscan</a>
          <a className="btn btn--ghost" href={solscan(`account/${claimed.destination}`)} target="_blank" rel="noreferrer">My wallet</a>
          <button className="btn btn--ghost" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

function WithdrawModal({ account, onClose, onDone, defaultTo }: { account: Account; onClose: () => void; onDone: () => void; defaultTo: string }) {
  const [to, setTo] = useState(defaultTo);
  const [state, setState] = useState<{ busy: boolean; error?: string; ok?: { lamports: number; signature?: string } }>({ busy: false });
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal stack" onClick={(event) => event.stopPropagation()}>
        <h3>Send fee wallet balance</h3>
        <p className="dim" style={{ margin: 0, fontSize: ".85rem" }}>
          Sends the SOL already sitting in {creatorName(account.creator)}&apos;s fee wallet ({formatSol(account.balances?.walletLamports ?? 0)}) to any
          address. The fee wallet pays the network fee. To pull new fees from pump.fun first, use Claim.
        </p>
        <input className="input mono" value={to} onChange={(event) => setTo(event.target.value.trim())} placeholder="Solana address" />
        {state.error && <div className="notice notice--err">{state.error}</div>}
        {state.ok && (
          <div className="notice notice--ok">
            Sent {formatSol(state.ok.lamports)}.{" "}
            {state.ok.signature && <a className="link" href={solscan(`tx/${state.ok.signature}`)} target="_blank" rel="noreferrer">View on Solscan →</a>}
          </div>
        )}
        <div className="row">
          <button
            className="btn"
            disabled={state.busy || !to}
            onClick={async () => {
              setState({ busy: true });
              try {
                const res = await post<{ ok?: boolean; lamports?: number; signature?: string; error?: string }>("/api/creator/withdraw", {
                  key: account.creator.key,
                  destination: to,
                });
                if (!res.ok) throw new Error(res.error || "Withdraw failed.");
                setState({ busy: false, ok: { lamports: res.lamports ?? 0, signature: res.signature } });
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
          This is the private key of {creatorName(account.creator)}&apos;s fee wallet. Import it into Phantom, Solflare or Backpack to control the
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

/**
 * On a profile or coin page: the claim card when this browser is signed in as the creator,
 * otherwise a "continue with" button that comes straight back here.
 */
export function OwnerClaim({ creatorKey, provider, name, next }: { creatorKey: string; provider: string; name: string; next: string }) {
  const { accounts, reload } = useAccounts();
  const mine = accounts?.find((item) => item.creator.key === creatorKey);
  if (accounts === null) return <div className="skeleton" style={{ height: 120 }} />;
  if (mine) return <AccountCard account={mine} onChange={reload} compact />;
  return (
    <div className="panel panel--solid stack">
      <span className="label" style={{ margin: 0 }}>Are you {name}?</span>
      <p className="dim" style={{ margin: 0, fontSize: ".85rem" }}>
        Fees from coins launched for this account wait in a wallet made only for it. Prove it&apos;s you with the same{" "}
        {providerMeta(provider).label} account, then claim right here.
      </p>
      <a className="btn btn--block continue" href={signInHref(provider, next)}>
        <ProviderLogo id={provider} size={16} /> {signInLabel(provider)}
      </a>
    </div>
  );
}
