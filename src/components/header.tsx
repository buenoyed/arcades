"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountMenu } from "@/components/account-menu";
import { useArcade } from "@/components/arcade";
import { WalletButton } from "@/components/wallet-button";

const LINKS = [
  { href: "/markets", label: "Markets" },
  { href: "/launch", label: "Launch" },
  { href: "/claim", label: "Claim" },
  { href: "/rewards", label: "Rewards" },
  { href: "/analytics", label: "Analytics" },
  { href: "/docs", label: "Docs" },
];

export function Header() {
  const pathname = usePathname();
  const arcade = useArcade();
  const home = pathname === "/";
  const current = (href: string) => (pathname === href || pathname.startsWith(`${href}/`) ? "page" : undefined);
  return (
    <header className={home ? "hdr hdr--home" : "hdr"}>
      <div className="wrap hdr__in">
        <Link href="/" className="brand" aria-label="ARCADES home">
          <img src="/assets/img/dice.png" alt="" />
          <span>ARCADES</span>
        </Link>
        <nav className="nav">
          {LINKS.map((item) => (
            <Link key={item.href} href={item.href} aria-current={current(item.href)}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="hdr__end">
          <span className="ctl">
            <button
              className="ctl__b hide-sm"
              type="button"
              aria-pressed={arcade.invert}
              onClick={() => { arcade.blip("press"); arcade.toggleInvert(); }}
            >
              invert
            </button>
            <button
              className="ctl__b"
              type="button"
              aria-pressed={arcade.music}
              onClick={() => { arcade.blip("press"); arcade.toggleMusic(); }}
            >
              music <span>{arcade.music ? "on" : "off"}</span>
            </button>
          </span>
          {!home && <Link href="/launch" className="btn btn--sm hide-md">Launch a coin</Link>}
          <AccountMenu />
          <WalletButton />
        </div>
      </div>
      <nav className="mnav">
        {LINKS.map((item) => (
          <Link key={item.href} href={item.href} aria-current={current(item.href)}>
            {item.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
