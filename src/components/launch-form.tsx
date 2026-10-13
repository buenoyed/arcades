"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { IdentityPicker, type PickedIdentity } from "@/components/identity-picker";
import { useWallet } from "@/components/wallet";
import { CARDS, cardForProvider } from "@/lib/cards";
import { providerMeta } from "@/lib/providers";
import { CREATOR_LAUNCH_FEE_SOL, MIN_HOLDING_TOKENS } from "@/lib/env";
import { ProviderLogo } from "@/components/logo";

type Stage = "idle" | "setup" | "upload" | "sign" | "buy" | "confirm" | "done";

const STAGE_TEXT: Record<Stage, string> = {
  idle: "",
  setup: "First launch on ARCADES: approve a one-time setup (about 0.004 SOL)…",
  upload: "Uploading image and building your coin…",
  sign: "Approve the transaction in your wallet…",
  buy: "Coin created. Approve the dev buy…",
  confirm: "Waiting for Solana to confirm…",
  done: "Live! Taking you to your coin…",
};

export function LaunchForm() {
  const router = useRouter();
  const wallet = useWallet();
  const [identity, setIdentity] = useState<PickedIdentity | null>(null);
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [website, setWebsite] = useState("");
  const [devBuy, setDevBuy] = useState("0");
  const [showLinks, setShowLinks] = useState(false);
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);

  const preview = useMemo(() => (image ? URL.createObjectURL(image) : null), [image]);
  const busy = stage !== "idle";

  function pickIdentity(value: PickedIdentity | null) {
    setIdentity(value);
    if (value && !name) {
      const base = (value.displayName || value.handle).slice(0, 32);
      setName(base);
      setSymbol(base.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase());
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!identity) return setError("Pick who the fees go to.");
    if (!image) return setError("Add an image for your coin.");
    if (!wallet.address) {
      wallet.connect();
      return;
    }

    try {
      setStage("upload");
      const form = new FormData();
      form.set("launcher", wallet.address);
      form.set("provider", identity.provider);
      form.set("providerId", identity.providerId);
      form.set("handle", identity.handle);
      form.set("name", name);
      form.set("symbol", symbol);
      form.set("description", description);
      form.set("twitter", twitter);
      form.set("telegram", telegram);
      form.set("website", website);
      form.set("devBuySol", devBuy || "0");
      form.set("image", image);
      type Prepared = { mint?: string; transactions?: string[]; setup?: { table: string; transaction: string }; error?: string };
      const prepare = async () => {
        const prep = await fetch("/api/launch/prepare", { method: "POST", body: form });
        return { ok: prep.ok, data: (await prep.json()) as Prepared };
      };
      let { ok, data: prepared } = await prepare();
      if (ok && prepared.setup) {
        setStage("setup");
        await wallet.send(prepared.setup.transaction);
        const adopted = await fetch("/api/launch/table", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ table: prepared.setup.table }),
        });
        if (!adopted.ok) throw new Error(((await adopted.json().catch(() => ({}))) as { error?: string }).error || "Setup failed. Try again.");
        setStage("upload");
        ({ ok, data: prepared } = await prepare());
      }
      if (!ok || !prepared.transactions?.length || !prepared.mint) throw new Error(prepared.error || "Could not prepare the launch.");

      setStage("sign");
      const [createTx, ...followUps] = prepared.transactions;
      const signature = await wallet.send(createTx);

      setStage("confirm");
      const confirm = await fetch("/api/launch/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mint: prepared.mint, signature }),
      });
      const confirmed = (await confirm.json()) as { ok?: boolean; error?: string };
      for (const tx of followUps) {
        setStage("buy");
        try {
          await wallet.send(tx);
        } catch {
          setError("Your coin launched, but the dev buy didn't go through. You can buy it on pump.fun.");
        }
      }
      setStage("done");
      router.push(`/coin/${prepared.mint}${confirmed.ok ? "?new=1" : "?pending=1"}`);
    } catch (err) {
      setStage("idle");
      const message = err instanceof Error ? err.message : "Launch failed.";
      setError(/reject|denied|cancel/i.test(message) ? "You cancelled the transaction." : message);
    }
  }

  const meta = identity ? providerMeta(identity.provider) : null;
  const card = identity ? cardForProvider(identity.provider) : null;

  return (
    <form className="launch" onSubmit={submit}>
      <div className="stack" style={{ gap: "1.4rem" }}>
        <section className="panel">
          <span className="label">1 · Who gets the creator fees?</span>
          <IdentityPicker value={identity} onChange={pickIdentity} />
        </section>

        <section className="panel stack">
          <span className="label">2 · Your coin</span>
          <label className="dropzone">
            <input
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              hidden
              onChange={(event) => setImage(event.target.files?.[0] ?? null)}
            />
            {preview ? <img src={preview} alt="" /> : <span className="px" style={{ fontSize: ".6rem" }}>+ ADD IMAGE</span>}
            <span className="hint">PNG, JPG, GIF or WebP · max 4 MB · square works best</span>
          </label>
          <div className="two">
            <label className="field">
              <span className="label">Name</span>
              <input className="input" value={name} maxLength={32} onChange={(event) => setName(event.target.value)} placeholder="Hollow Knight Coin" />
            </label>
            <label className="field">
              <span className="label">Ticker</span>
              <div className="input-wrap">
                <span className="pre">$</span>
                <input
                  className="input"
                  value={symbol}
                  maxLength={10}
                  onChange={(event) => setSymbol(event.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase())}
                  placeholder="KNIGHT"
                />
              </div>
            </label>
          </div>
          <label className="field">
            <span className="label">Description</span>
            <textarea
              className="textarea"
              value={description}
              maxLength={500}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Why this game deserves a coin."
            />
          </label>
          <button type="button" className="link silk" style={{ justifySelf: "start" }} onClick={() => setShowLinks((value) => !value)}>
            {showLinks ? "− Hide links" : "+ Add links (optional)"}
          </button>
          {showLinks && (
            <div className="stack">
              <input className="input" value={twitter} onChange={(event) => setTwitter(event.target.value)} placeholder="https://x.com/…" />
              <input className="input" value={telegram} onChange={(event) => setTelegram(event.target.value)} placeholder="https://t.me/…" />
              <input className="input" value={website} onChange={(event) => setWebsite(event.target.value)} placeholder="https://… (defaults to the game's page)" />
            </div>
          )}
        </section>

        <section className="panel">
          <span className="label">3 · Dev buy (optional)</span>
          <div className="input-wrap">
            <input
              className="input"
              type="number"
              min="0"
              max="50"
              step="0.01"
              value={devBuy}
              onChange={(event) => setDevBuy(event.target.value)}
            />
          </div>
          <div className="quick">
            {["0", "0.1", "0.5", "1", "2"].map((value) => (
              <button type="button" key={value} className="tab" aria-pressed={devBuy === value} onClick={() => setDevBuy(value)}>
                {value === "0" ? "None" : `${value} SOL`}
              </button>
            ))}
          </div>
          <p className="hint">Buy your own coin in the same transaction, before anyone else can.</p>
        </section>
      </div>

      <aside className="preview stack">
        <div className="panel panel--solid stack">
          <div className="row" style={{ gap: "1rem", flexWrap: "nowrap" }}>
            {preview ? (
              <img src={preview} alt="" style={{ width: 84, height: 84, objectFit: "cover", border: "2px solid #fff" }} />
            ) : (
              <div className="skeleton" style={{ width: 84, height: 84 }} />
            )}
            <div style={{ minWidth: 0 }}>
              <div className="px" style={{ fontSize: ".7rem", lineHeight: 1.6, wordBreak: "break-word" }}>{name || "Your coin"}</div>
              <div className="silk dim">${symbol || "TICKER"}</div>
            </div>
          </div>
          <hr className="divider" style={{ margin: 0 }} />
          <div>
            <div className="kv">
              <span>Creator fees go to</span>
              {identity ? (
                <span className="kv__who">
                  {identity.avatar ? <img src={identity.avatar} alt="" /> : <ProviderLogo id={identity.provider} size={16} />}
                  <span>{identity.displayName || identity.handle}</span>
                </span>
              ) : (
                <span>—</span>
              )}
            </div>
            <div className="kv">
              <span>Platform</span>
              <span>{meta?.label ?? "—"}</span>
            </div>
            <div className="kv">
              <span>Claim with</span>
              <span style={{ textAlign: "right" }}>{meta ? (identity?.provider === "steam" ? "Steamworks key" : identity?.provider === "steamuser" ? "Steam login" : `${meta.label} login`) : "—"}</span>
            </div>
            <div className="kv">
              <span>Network</span>
              <span>Solana · pump.fun</span>
            </div>
            <div className="kv">
              <span>Dev buy</span>
              <span>{Number(devBuy) > 0 ? `${devBuy} SOL` : "None"}</span>
            </div>
            <div className="kv">
              <span>Launch fee (to the creator)</span>
              <span>{CREATOR_LAUNCH_FEE_SOL} SOL</span>
            </div>
            <div className="kv">
              <span>Fee split{card ? " (locked)" : ""}</span>
              <span style={{ whiteSpace: "normal", textAlign: "right" }}>
                {!identity ? "—" : card ? `50% creator · 50% holder ${CARDS[card].label} cards` : "100% creator"}
              </span>
            </div>
          </div>
          {meta && <p className="hint" style={{ margin: 0 }}>{meta.proof}</p>}
          {error && <div className="notice notice--err">{error}</div>}
          {busy && (
            <div className="notice">
              <span className="spin" /> {STAGE_TEXT[stage]}
            </div>
          )}
          <button className="btn btn--lg btn--block" disabled={busy}>
            {wallet.address ? "Launch coin" : "Connect wallet to launch"}
          </button>
          <p className="hint" style={{ margin: 0 }}>
            You pay pump.fun&apos;s network costs (about 0.02 SOL), a {CREATOR_LAUNCH_FEE_SOL} SOL launch fee that goes
            straight to the creator&apos;s fee wallet
            {card ? `, about 0.008 SOL to set up the fee split and the coin's ${CARDS[card].label} card wallet,` : ","} and any dev buy.
            You never get the creator fees.{" "}
            {card
              ? `Half go to the verified ${meta?.label} account, half buy ${CARDS[card].name}s for holders of ${MIN_HOLDING_TOKENS.toLocaleString("en-US")}+ tokens.`
              : identity
                ? `All of them go to the verified ${meta?.label} account.`
                : `Half go to the verified account, half buy Steam or Roblox gift cards for holders.`}
          </p>
        </div>
      </aside>
    </form>
  );
}
