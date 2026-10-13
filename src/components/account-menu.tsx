"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ProviderLogo } from "@/components/logo";
import { providerMeta } from "@/lib/providers";

type SessionAccount = { key: string; provider: string; name: string; avatar: string | null; path: string };

/** Signed-in creator accounts, top right. Hidden until someone signs in. */
export function AccountMenu() {
  const pathname = usePathname();
  const [accounts, setAccounts] = useState<SessionAccount[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/session", { cache: "no-store" }).catch(() => null);
    const data = res?.ok ? ((await res.json()) as { accounts?: SessionAccount[] }) : null;
    setAccounts(data?.accounts ?? []);
  }, []);

  useEffect(() => {
    load();
    window.addEventListener("arcades:session", load);
    return () => window.removeEventListener("arcades:session", load);
  }, [load]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (!accounts.length) return null;

  async function disconnect(key: string) {
    await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
    window.dispatchEvent(new Event("arcades:session"));
  }

  const first = accounts[0];
  return (
    <div className="acctmenu" ref={box}>
      <button className="acctmenu__chip" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span className="acctmenu__faces">
          {accounts.slice(0, 3).map((item) =>
            item.avatar ? <img key={item.key} src={item.avatar} alt="" /> : <span key={item.key} className="acctmenu__face"><ProviderLogo id={item.provider} size={12} /></span>,
          )}
        </span>
        <span className="acctmenu__name hide-sm">{accounts.length === 1 ? first.name : `${accounts.length} accounts`}</span>
      </button>
      {open && (
        <div className="acctmenu__pop panel panel--solid">
          <div className="silk dim" style={{ fontSize: ".8rem", marginBottom: ".4rem" }}>Signed in as</div>
          <div className="stack" style={{ gap: ".3rem" }}>
            {accounts.map((item) => (
              <div key={item.key} className="acctmenu__row">
                <Link href={item.path} className="row grow" style={{ flexWrap: "nowrap", gap: ".55rem", minWidth: 0 }}>
                  {item.avatar ? <img className="acctmenu__img" src={item.avatar} alt="" /> : <span className="acctmenu__img" />}
                  <span style={{ minWidth: 0 }}>
                    <span className="acctmenu__label">{item.name}</span>
                    <span className="dim row" style={{ fontSize: ".72rem", gap: ".3rem" }}>
                      <ProviderLogo id={item.provider} size={10} /> {providerMeta(item.provider).label}
                    </span>
                  </span>
                </Link>
                <button className="acctmenu__x" title={`Disconnect ${item.name}`} onClick={() => disconnect(item.key)}>✕</button>
              </div>
            ))}
          </div>
          <hr className="divider" style={{ margin: ".8rem 0" }} />
          <div className="stack" style={{ gap: ".5rem" }}>
            <Link href="/claim" className="btn btn--sm btn--block">Claim fees</Link>
            <Link href="/claim" className="btn btn--sm btn--ghost btn--block">+ Add account</Link>
          </div>
        </div>
      )}
    </div>
  );
}
