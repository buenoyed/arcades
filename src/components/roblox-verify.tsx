"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Copy } from "@/components/copy";
import { IdentityPicker, type PickedIdentity } from "@/components/identity-picker";

async function post<T>(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({}))) as T & { error?: string };
}

export function RobloxVerify({ next = "/claim" }: { next?: string }) {
  const router = useRouter();
  const [user, setUser] = useState<PickedIdentity | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCode(null);
    setError(null);
    if (!user) return;
    post<{ code?: string }>("/api/verify/roblox/code", { userId: user.providerId }).then((data) => {
      if (data.code) setCode(data.code);
      else setError(data.error || "Could not make a code.");
    });
  }, [user]);

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    if (!user) return setError("Pick your Roblox account first.");
    setBusy(true);
    setError(null);
    try {
      const data = await post<{ ok?: boolean }>("/api/verify/roblox/check", { userId: user.providerId });
      if (!data.ok) throw new Error(data.error || "Verification failed.");
      window.dispatchEvent(new Event("arcades:session"));
      router.push(`${next}${next.includes("?") ? "&" : "?"}linked=roblox`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="launch" onSubmit={verify}>
      <div className="stack" style={{ gap: "1.4rem" }}>
        <section className="panel">
          <span className="label">1 · Your Roblox account</span>
          <IdentityPicker value={user} onChange={setUser} only="roblox" />
        </section>
        <section className="panel stack">
          <span className="label">2 · Put this code in your Roblox About</span>
          {code ? (
            <div className="row" style={{ gap: ".6rem" }}>
              <Copy value={code} label="Code" full />
            </div>
          ) : (
            <p className="dim" style={{ margin: 0 }}>{user ? "Making your code…" : "Pick your account above to get a code."}</p>
          )}
          <ol className="dim" style={{ margin: 0, paddingLeft: "1.2rem", fontSize: ".85rem" }}>
            <li>
              Open{" "}
              <a className="link" href="https://www.roblox.com/my/account#!/info" target="_blank" rel="noreferrer">
                roblox.com → Settings → Account Info
              </a>{" "}
              (or your profile&apos;s About on the app).
            </li>
            <li>Paste the code anywhere in your About / Description and save.</li>
            <li>Come back and press Verify. You can remove the code straight after.</li>
          </ol>
        </section>
      </div>
      <aside className="preview stack">
        <div className="panel panel--solid stack">
          <div className="row" style={{ flexWrap: "nowrap" }}>
            {user?.avatar ? <img src={user.avatar} alt="" style={{ width: 72, border: "2px solid #fff" }} /> : <div className="skeleton" style={{ width: 72, height: 72 }} />}
            <div style={{ minWidth: 0 }}>
              <div className="silk">{user?.displayName ?? "No account picked"}</div>
              <div className="dim" style={{ fontSize: ".8rem" }}>{user ? `@${user.handle}` : "—"}</div>
            </div>
          </div>
          {error && <div className="notice notice--err">{error}</div>}
          <button className="btn btn--lg btn--block" disabled={busy || !code}>
            {busy ? <span className="spin" /> : null} Verify with Roblox
          </button>
          <p className="hint" style={{ margin: 0 }}>
            Only the owner can edit a Roblox profile, so the code in your About proves the account is yours. The code only
            works from this browser.
          </p>
        </div>
      </aside>
    </form>
  );
}
