"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { createAppKit, useAppKit, useAppKitAccount, useAppKitProvider, useDisconnect } from "@reown/appkit/react";
import { solana } from "@reown/appkit/networks";
import { SolanaAdapter, type Provider } from "@reown/appkit-adapter-solana/react";
import { VersionedTransaction } from "@solana/web3.js";

type WalletState = {
  configured: boolean;
  ready: boolean;
  address: string | null;
  label: string | null;
  connect: () => void;
  disconnect: () => Promise<void>;
  /** Signs a base64 transaction (possibly already partially signed) and broadcasts it. Returns the signature. */
  send: (base64: string) => Promise<string>;
  /** Signs a UTF-8 message with the connected wallet. Returns the raw 64-byte signature. */
  signMessage: (message: string) => Promise<Uint8Array>;
};

const WalletContext = createContext<WalletState>({
  configured: false,
  ready: true,
  address: null,
  label: null,
  connect: () => alert("Wallet connect isn't configured yet. Set NEXT_PUBLIC_REOWN_PROJECT_ID."),
  disconnect: async () => undefined,
  send: async () => {
    throw new Error("Wallet connect isn't configured yet.");
  },
  signMessage: async () => {
    throw new Error("Wallet connect isn't configured yet.");
  },
});

export function useWallet() {
  return useContext(WalletContext);
}

function fromBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID;
const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://usearcades.fun").replace(/\/$/, "");

if (projectId) {
  createAppKit({
    projectId,
    adapters: [new SolanaAdapter()],
    networks: [solana],
    defaultNetwork: solana,
    metadata: {
      name: "ARCADES",
      description: "The game launchpad on pump.fun. Fees fund the game.",
      url: typeof window !== "undefined" ? window.location.origin : appUrl,
      icons: [`${appUrl}/assets/img/dice.png`],
    },
    themeMode: "dark",
    themeVariables: {
      "--w3m-accent": "#ffffff",
      "--w3m-color-mix": "#000000",
      "--w3m-color-mix-strength": 40,
      "--w3m-border-radius-master": "0px",
      "--w3m-font-family": "ui-monospace, SFMono-Regular, Menlo, monospace",
    },
    features: {
      analytics: false,
      email: true,
      socials: ["google", "x", "discord", "github", "apple"],
      emailShowWallets: true,
      swaps: false,
      onramp: false,
    },
  });
}

function ReownBridge({ children }: { children: ReactNode }) {
  const { open } = useAppKit();
  const { disconnect } = useDisconnect();
  const account = useAppKitAccount({ namespace: "solana" });
  const { walletProvider } = useAppKitProvider<Provider>("solana");
  const address = account.isConnected ? account.address ?? null : null;

  const send = useCallback(
    async (base64: string) => {
      if (!address || !walletProvider) throw new Error("Connect a Solana wallet first.");
      return walletProvider.signAndSendTransaction(VersionedTransaction.deserialize(fromBase64(base64)));
    },
    [address, walletProvider],
  );

  const signMessage = useCallback(
    async (message: string) => {
      if (!address || !walletProvider) throw new Error("Connect a Solana wallet first.");
      return walletProvider.signMessage(new TextEncoder().encode(message));
    },
    [address, walletProvider],
  );

  const label = account.embeddedWalletInfo?.user?.email ?? account.embeddedWalletInfo?.user?.username ?? null;

  const value = useMemo<WalletState>(
    () => ({
      configured: true,
      ready: account.status !== "connecting" && account.status !== "reconnecting",
      address,
      label,
      connect: () => void open({ view: "Connect", namespace: "solana" }),
      disconnect: () => disconnect({ namespace: "solana" }),
      send,
      signMessage,
    }),
    [account.status, address, label, open, disconnect, send, signMessage],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  if (!projectId) return <>{children}</>;
  return <ReownBridge>{children}</ReownBridge>;
}
