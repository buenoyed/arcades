"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IdentityPicker, type PickedIdentity } from "@/components/identity-picker";

export function SteamVerify({ next = "/claim" }: { next?: string }) {
  const router = useRouter();
  const [app, setApp] = useState<PickedIdentity | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!app) return setError("Pick your game first.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/steam/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appid: app.providerId, apiKey: apiKey.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!data.ok) throw new Error(data.error || "Verification failed.");
      setApiKey("");
      window.dispatchEvent(new Event("arcades:session"));
      router.push(`${next}${next.includes("?") ? "&" : "?"}linked=steam`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="launch" onSubmit={submit}>
      <div className="stack" style={{ gap: "1.4rem" }}>
        <section className="panel">
          <span className="label">1 · Your game on Steam</span>
          <IdentityPicker value={app} onChange={setApp} only="steam" />
          <p className="hint" style={{ marginBottom: 0 }}>
            Claiming for a Steam profile, not a game?{" "}
            <a className="link" href={`/api/auth/steamuser?next=${encodeURIComponent(next)}`}>Sign in through Steam</a> instead.
          </p>
        </section>
        <section className="panel stack">
          <span className="label">2 · Steamworks publisher Web API key</span>
          <input
            className="input mono"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder="32-character key"
            autoComplete="off"
            spellCheck={false}
          />
          <ol className="dim" style={{ margin: 0, paddingLeft: "1.2rem", fontSize: ".85rem" }}>
            <li>Open Steamworks → Users &amp; Permissions → Manage Groups.</li>
            <li>Pick the group that owns this app and create a Web API key (or copy the existing one).</li>
            <li>Paste it here. We send it only to Steam's official partner API to check it owns the app, and never store it.</li>
            <li>Rotate the key in Steamworks afterwards if you want.</li>
          </ol>
        </section>
      </div>
      <aside className="preview stack">
        <div className="panel panel--solid stack">
          <div className="row" style={{ flexWrap: "nowrap" }}>
            {app?.avatar ? <img src={app.avatar} alt="" style={{ width: 120, border: "2px solid #fff" }} /> : <div className="skeleton" style={{ width: 120, height: 56 }} />}
            <div>
              <div className="silk">{app?.displayName ?? "No game picked"}</div>
              <div className="dim" style={{ fontSize: ".8rem" }}>{app ? `App ${app.providerId}` : "—"}</div>
            </div>
          </div>
          {error && <div className="notice notice--err">{error}</div>}
          <button className="btn btn--lg btn--block" disabled={busy || !app || apiKey.trim().length < 32}>
            {busy ? <span className="spin" /> : null} Verify with Steam
          </button>
          <p className="hint" style={{ margin: 0 }}>
            Steam has no "sign in as publisher" button, so the publisher key is the official proof: only Steamworks
            partners who own the app can create one that lists it.
          </p>
        </div>
      </aside>
    </form>
  );
}
