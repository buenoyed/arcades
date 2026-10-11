"use client";

import { useState } from "react";
import { shortAddress } from "@/lib/format";

export function Copy({ value, label, full = false }: { value: string; label?: string; full?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="copy mono"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
      title={value}
    >
      {label && <span className="dim">{label}</span>}
      <span>{full ? value : shortAddress(value, 5)}</span>
      <span className="dim">{done ? "✓" : "⧉"}</span>
    </button>
  );
}
