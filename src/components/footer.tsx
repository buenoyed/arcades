"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Copy } from "@/components/copy";
import { TOKEN_CA } from "@/lib/env";

export function Footer() {
  if (usePathname() === "/") return null;
  return (
    <footer className="ftr">
      <div className="wrap ftr__in">
        <span className="row" style={{ gap: "1rem" }}>
          <span className="silk">ARCADES © {new Date().getFullYear()}</span>
          {TOKEN_CA && <Copy value={TOKEN_CA} label="CA" />}
        </span>
        <span className="row" style={{ gap: "1.2rem" }}>
          <Link href="/docs">Docs</Link>
          <Link href="/docs#security">Security</Link>
          <Link href="/docs#terms">Terms</Link>
          <a href="https://pump.fun" target="_blank" rel="noreferrer">Built on pump.fun</a>
        </span>
      </div>
    </footer>
  );
}
