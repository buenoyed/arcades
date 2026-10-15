"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy } from "@/components/copy";
import { formatSol } from "@/lib/format";

export type OpsWallet = {
  key: string;
  kind: string;
  label: string;
  address: string;
  lamports: number | null;
};

export function OpsLogin() {
  const router = useRouter();
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ops/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phrase }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Sign in failed.");
      setPhrase("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" style={{ maxWidth: 420 }} onSubmit={submit}>
      <input
        className="input"
        type="password"
        autoComplete="current-password"
        placeholder="Ops phrase"
        value={phrase}
        onChange={(e) => setPhrase(e.target.value)}
        required
      />
      <button className="btn" disabled={busy || !phrase}>{busy ? "Checking…" : "Open ops"}</button>
      {error && <div className="notice notice--err">{error}</div>}
    </form>
  );
}

export function OpsLogout() {
  const router = useRouter();
  async function logout() {
    await fetch("/api/ops/session", { method: "DELETE" });
    router.refresh();
  }
  return <button className="btn btn--sm btn--ghost" onClick={logout}>Sign out</button>;
}

export function OpsWallets({ wallets }: { wallets: OpsWallet[] }) {
  const router = useRouter();
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reveal(keys: string[]) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ops/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keys }),
      });
      const data = (await res.json().catch(() => ({}))) as { secrets?: Record<string, string>; error?: string };
      if (res.status === 401) router.refresh();
      if (!res.ok || !data.secrets) throw new Error(data.error || "Could not load keys.");
      setSecrets((current) => ({ ...current, ...data.secrets }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load keys.");
    } finally {
      setBusy(false);
    }
  }

  const shown = Object.keys(secrets).length > 0;

  return (
    <div className="stack">
      <div className="row" style={{ gap: ".6rem" }}>
        <button className="btn btn--sm" disabled={busy || !wallets.length} onClick={() => reveal(wallets.map((w) => w.key))}>
          {busy ? "Loading…" : "Show all private keys"}
        </button>
        {shown && (
          <button className="btn btn--sm btn--ghost" onClick={() => setSecrets({})}>
            Hide private keys
          </button>
        )}
      </div>
      {error && <div className="notice notice--err">{error}</div>}
      {wallets.length === 0 ? (
        <p className="dim">No wallets in the vault yet.</p>
      ) : (
        <div className="tbl">
          <div className="tbl__row tbl__head" style={{ gridTemplateColumns: "1.4fr 1fr .7fr 2fr" }}>
            <span>Wallet</span>
            <span>Public key</span>
            <span>Balance</span>
            <span>Private key</span>
          </div>
          {wallets.map((wallet) => (
            <div key={wallet.key} className="tbl__row" style={{ gridTemplateColumns: "1.4fr 1fr .7fr 2fr" }}>
              <span>
                <b>{wallet.label}</b>
                <br />
                <span className="dim mono" style={{ fontSize: ".75rem" }}>{wallet.kind} · {wallet.key}</span>
              </span>
              <span>
                <Copy value={wallet.address} />{" "}
                <a className="link" href={`https://solscan.io/account/${wallet.address}`} target="_blank" rel="noreferrer">↗</a>
              </span>
              <span>{wallet.lamports === null ? "—" : formatSol(wallet.lamports)}</span>
              <span style={{ wordBreak: "break-all" }}>
                {secrets[wallet.key] ? (
                  <Copy value={secrets[wallet.key]} full />
                ) : (
                  <button className="btn btn--sm btn--ghost" disabled={busy} onClick={() => reveal([wallet.key])}>
                    Reveal
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
