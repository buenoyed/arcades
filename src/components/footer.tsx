"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Copy } from "@/components/copy";
import { TOKEN_CA } from "@/lib/env";

export function MadeBy() {
  return (
    <a className="madeby" href="https://x.com/buenoyed" target="_blank" rel="noreferrer">
      made by <b>@buenoyed</b>
    </a>
  );
}

export function Footer() {
  if (usePathname() === "/") return null;
  return <FooterBar />;
}

export function FooterBar({ flush = false }: { flush?: boolean }) {
  return (
    <footer className="ftr" style={flush ? { marginTop: 0 } : undefined}>
      <div className="wrap ftr__in">
        <span className="row" style={{ gap: "1rem" }}>
          <span className="silk">ARCADES © {new Date().getFullYear()}</span>
          {TOKEN_CA && <Copy value={TOKEN_CA} label="CA" />}
          <MadeBy />
        </span>
        <span className="row" style={{ gap: "1.2rem" }}>
          <Link href="/docs">Docs</Link>
          <a href="https://pump.fun" target="_blank" rel="noreferrer">Built on pump.fun</a>
        </span>
      </div>
    </footer>
  );
}
