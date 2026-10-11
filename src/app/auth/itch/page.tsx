"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function ItchCallback() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get("access_token");
    const state = params.get("state");
    window.history.replaceState(null, "", window.location.pathname);
    if (!token || !state) {
      setError("itch.io didn't return a sign-in.");
      return;
    }
    fetch("/api/auth/itch/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, state }),
    })
      .then((res) => res.json())
      .then((data: { ok?: boolean; next?: string; error?: string }) => {
        if (!data.ok) throw new Error(data.error || "Verification failed.");
        router.replace(`${data.next || "/claim"}?linked=itch`);
      })
      .catch((err: Error) => setError(err.message));
  }, [router]);

  return (
    <section className="section">
      <div className="wrap center stack">
        {error ? (
          <>
            <div className="notice notice--err">{error}</div>
            <div>
              <a className="btn" href="/claim">Back to claim</a>
            </div>
          </>
        ) : (
          <p className="silk">
            <span className="spin" /> Checking your itch.io account…
          </p>
        )}
      </div>
    </section>
  );
}
