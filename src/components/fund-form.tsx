"use client";

import { useState } from "react";

type FormState = {
  name: string;
  email: string;
  twitter: string;
  idea: string;
  details: string;
};

const INITIAL: FormState = { name: "", email: "", twitter: "", idea: "", details: "" };

export function FundForm() {
  const [form, setForm] = useState<FormState>(INITIAL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  function update(field: keyof FormState, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/fund/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to submit application.");
      setSuccess(true);
      setForm(INITIAL);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (success) {
    return (
      <div className="fund-form fund-form--success">
        <svg className="fund-form__check" viewBox="0 0 16 16" aria-hidden>
          <path d="M3 8l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        <h3>Application Submitted!</h3>
        <p className="dim">We'll review your idea and get back to you at the email you provided.</p>
        <button className="btn btn--ghost" onClick={() => setSuccess(false)}>Submit another idea</button>
      </div>
    );
  }

  return (
    <form className="fund-form" onSubmit={submit}>
      <div className="fund-form__row">
        <div className="fund-form__field">
          <label htmlFor="fund-name">Name *</label>
          <input
            id="fund-name"
            className="input"
            type="text"
            value={form.name}
            onChange={(e) => update("name", e.target.value)}
            placeholder="Your name"
            required
            maxLength={100}
          />
        </div>
        <div className="fund-form__field">
          <label htmlFor="fund-email">Email *</label>
          <input
            id="fund-email"
            className="input"
            type="email"
            value={form.email}
            onChange={(e) => update("email", e.target.value)}
            placeholder="you@example.com"
            required
            maxLength={200}
          />
        </div>
      </div>
      <div className="fund-form__field">
        <label htmlFor="fund-twitter">X / Twitter</label>
        <input
          id="fund-twitter"
          className="input"
          type="text"
          value={form.twitter}
          onChange={(e) => update("twitter", e.target.value)}
          placeholder="@handle"
          maxLength={50}
        />
      </div>
      <div className="fund-form__field">
        <label htmlFor="fund-idea">Game Idea *</label>
        <textarea
          id="fund-idea"
          className="input"
          value={form.idea}
          onChange={(e) => update("idea", e.target.value)}
          placeholder="Describe your game idea in a few sentences..."
          required
          rows={3}
          maxLength={2000}
        />
      </div>
      <div className="fund-form__field">
        <label htmlFor="fund-details">Additional Details</label>
        <textarea
          id="fund-details"
          className="input"
          value={form.details}
          onChange={(e) => update("details", e.target.value)}
          placeholder="Team background, timeline, tech stack, links to previous work, anything else..."
          rows={4}
          maxLength={5000}
        />
      </div>
      {error && <div className="notice notice--err">{error}</div>}
      <button className="btn btn--lg" type="submit" disabled={busy}>
        {busy ? <span className="spin" /> : null}
        Submit Application
      </button>
    </form>
  );
}
