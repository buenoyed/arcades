import type { Metadata, Viewport } from "next";
import { ArcadeProvider } from "@/components/arcade";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { WalletProvider } from "@/components/wallet";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://usearcades.fun"),
  title: { default: "ARCADES — the game launchpad", template: "%s · ARCADES" },
  description:
    "Launch a pump.fun coin for any Steam game, Steam player, Roblox creator or Fortnite creator. Every trade pays the real dev and buys Steam, Roblox or Fortnite gift cards for holders.",
  icons: { icon: "/assets/img/dice.png" },
  openGraph: { title: "ARCADES", description: "The game launchpad. Fees fund the game.", images: ["/assets/clips/c02.jpg"] },
};

export const viewport: Viewport = { themeColor: "#000000", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <ArcadeProvider>
          <WalletProvider>
            <Header />
            <main>{children}</main>
            <Footer />
          </WalletProvider>
        </ArcadeProvider>
        <div className="fx-grain" aria-hidden />
        <div className="fx-scan" aria-hidden />
      </body>
    </html>
  );
}
