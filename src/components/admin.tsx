"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AdminLogin() {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/k4c69dabece1797/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Sign in failed.");
      setKey("");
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
        placeholder="Admin key"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        required
      />
      <button className="btn" disabled={busy || !key}>{busy ? "Checking…" : "Open admin"}</button>
      {error && <div className="notice notice--err">{error}</div>}
    </form>
  );
}

export function AdminLogout() {
  const router = useRouter();
  async function logout() {
    await fetch("/api/k4c69dabece1797/session", { method: "DELETE" });
    router.refresh();
  }
  return <button className="btn btn--sm btn--ghost" onClick={logout}>Sign out</button>;
}

type Status = "pending" | "approved" | "rejected";

export function ApplicationActions({ id, status, notes }: { id: string; status: Status; notes: string | null }) {
  const router = useRouter();
  const [draft, setDraft] = useState(notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(next: Status) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/k4c69dabece1797/applications/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next, notes: draft }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Save failed.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: ".5rem" }}>
      <textarea className="textarea" rows={2} placeholder="Private notes" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} />
      <div className="row" style={{ gap: ".5rem", flexWrap: "wrap" }}>
        <button className="btn btn--sm" disabled={busy} onClick={() => save("approved")}>Approve</button>
        <button className="btn btn--sm btn--ghost" disabled={busy} onClick={() => save("rejected")}>Reject</button>
        {status !== "pending" && (
          <button className="btn btn--sm btn--ghost" disabled={busy} onClick={() => save("pending")}>Back to pending</button>
        )}
        <button className="btn btn--sm btn--ghost" disabled={busy} onClick={() => save(status)}>Save notes</button>
      </div>
      {error && <div className="notice notice--err">{error}</div>}
    </div>
  );
}
