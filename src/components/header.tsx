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

function ThemeIcon({ light }: { light: boolean }) {
  if (light) {
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="2.35" fill="currentColor" />
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="square"
          d="M8 1.15v1.9M8 12.95v1.9M1.15 8h1.9M12.95 8h1.9M3.15 3.15l1.35 1.35M11.5 11.5l1.35 1.35M12.85 3.15 11.5 4.5M4.5 11.5 3.15 12.85"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path fill="currentColor" d="M9.15 1.35a6.15 6.15 0 1 0 5.5 9.15 5 5 0 0 1-5.5-9.15z" />
    </svg>
  );
}

function AudioIcon({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path fill="currentColor" d="M1.6 6.1h2.35L7.7 3.15v9.7L3.95 9.9H1.6z" />
      {on ? (
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="square"
          d="M10.15 5.55a3.05 3.05 0 0 1 0 4.9M12.05 3.7a5.2 5.2 0 0 1 0 8.6"
        />
      ) : (
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="square"
          d="M10.35 6.15 13.7 9.85M13.7 6.15 10.35 9.85"
        />
      )}
    </svg>
  );
}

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
              className="ctl__b"
              type="button"
              aria-pressed={arcade.invert}
              aria-label={arcade.invert ? "Switch to dark mode" : "Switch to light mode"}
              title={arcade.invert ? "Switch to dark mode" : "Switch to light mode"}
              onClick={() => { arcade.blip("press"); arcade.toggleInvert(); }}
            >
              <ThemeIcon light={arcade.invert} />
            </button>
            <button
              className="ctl__b"
              type="button"
              aria-pressed={arcade.music}
              aria-label={arcade.music ? "Turn music off" : "Turn music on"}
              title={arcade.music ? "Turn music off" : "Turn music on"}
              onClick={() => { arcade.blip("press"); arcade.toggleMusic(); }}
            >
              <AudioIcon on={arcade.music} />
            </button>
          </span>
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
