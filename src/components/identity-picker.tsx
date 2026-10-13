"use client";

import { useEffect, useRef, useState } from "react";
import { CARDS, cardForProvider } from "@/lib/cards";
import { ACTIVE_PROVIDERS, providerMeta, type ProviderId } from "@/lib/providers";
import { ProviderLogo } from "@/components/logo";

export type PickedIdentity = {
  key: string;
  provider: ProviderId;
  providerId: string;
  handle: string;
  displayName: string | null;
  avatar: string | null;
  url: string;
  subtitle: string | null;
  verified: boolean;
};

export function IdentityPicker({
  value,
  onChange,
  initialProvider = "steam",
  only,
}: {
  value: PickedIdentity | null;
  onChange: (value: PickedIdentity | null) => void;
  initialProvider?: ProviderId;
  /** Search one platform only, with no platform tabs. */
  only?: ProviderId;
}) {
  const [provider, setProvider] = useState<ProviderId>(only ?? initialProvider);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedIdentity[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const meta = providerMeta(provider);
  const card = cardForProvider(provider);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setError(null);
      return;
    }
    const id = ++seq.current;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/identities/search?provider=${provider}&q=${encodeURIComponent(q)}`);
        const data = (await res.json()) as { results?: PickedIdentity[]; error?: string };
        if (id !== seq.current) return;
        setResults(data.results ?? []);
        setError(data.error ?? null);
      } catch {
        if (id === seq.current) setError("Lookup failed. Try again.");
      } finally {
        if (id === seq.current) setLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [provider, query]);

  return (
    <div>
      {!only && (
        <div className="tabs" role="group" aria-label="Platform">
          {ACTIVE_PROVIDERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="tab"
              aria-pressed={provider === item.id}
              onClick={() => {
                setProvider(item.id);
                setResults([]);
                onChange(null);
              }}
            >
              <ProviderLogo id={item.id} size={16} /> {item.label}
            </button>
          ))}
        </div>
      )}
      {!only && (
        <p className="hint" style={{ margin: ".6rem 0" }}>
          {meta.blurb}
          {card && ` Half the fees buy ${CARDS[card].name}s for holders.`}
          {provider === "steam" && (
            <>
              {" "}Backing a person instead?{" "}
              <button
                type="button"
                className="link"
                style={{ background: "none", border: 0, padding: 0, cursor: "pointer", font: "inherit" }}
                onClick={() => {
                  setProvider("steamuser");
                  setResults([]);
                  onChange(null);
                }}
              >
                Use Steam account
              </button>
              .
            </>
          )}
        </p>
      )}
      <input
        className="input"
        placeholder={meta.placeholder}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        autoComplete="off"
        spellCheck={false}
      />
      <div className="results">
        {loading && (
          <div className="dim" style={{ fontSize: ".85rem" }}>
            <span className="spin" /> Searching {meta.label}…
          </div>
        )}
        {!loading && error && <div className="notice notice--err">{error}</div>}
        {!loading && !error && query.trim().length >= 2 && results.length === 0 && (
          <div className="dim" style={{ fontSize: ".85rem" }}>No {meta.label} match. Check the spelling or paste a link.</div>
        )}
        {results.map((item) => (
          <button
            type="button"
            key={item.key}
            className="result"
            aria-pressed={value?.key === item.key}
            onClick={() => onChange(value?.key === item.key ? null : item)}
          >
            {item.avatar ? (
              <img src={item.avatar} alt="" style={item.provider === "steam" ? { width: 92, height: 43 } : undefined} />
            ) : (
              <span className="avatar" />
            )}
            <span className="grow" style={{ minWidth: 0 }}>
              <span className="result__name">{item.displayName || item.handle}</span>
              <span className="dim" style={{ display: "block", fontSize: ".78rem" }}>
                {item.subtitle ?? item.url}
              </span>
            </span>
            {item.verified && <span className="tag tag--ok">Verified</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
