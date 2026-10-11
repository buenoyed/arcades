"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { toSolanaWalletConnectors, useSignAndSendTransaction, useWallets } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import bs58 from "bs58";

type WalletState = {
  configured: boolean;
  ready: boolean;
  address: string | null;
  label: string | null;
  connect: () => void;
  disconnect: () => Promise<void>;
  /** Signs a base64 transaction (possibly already partially signed) and broadcasts it. Returns the signature. */
  send: (base64: string) => Promise<string>;
};

const WalletContext = createContext<WalletState>({
  configured: false,
  ready: true,
  address: null,
  label: null,
  connect: () => alert("Wallet login isn't configured yet. Set NEXT_PUBLIC_PRIVY_APP_ID."),
  disconnect: async () => undefined,
  send: async () => {
    throw new Error("Wallet login isn't configured yet.");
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

function PrivyBridge({ children }: { children: ReactNode }) {
  const { ready, authenticated, login, logout, user } = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const { signAndSendTransaction } = useSignAndSendTransaction();
  const wallet = authenticated ? wallets[0] : undefined;

  const send = useCallback(
    async (base64: string) => {
      if (!wallet) throw new Error("Connect a Solana wallet first.");
      const { signature } = await signAndSendTransaction({
        transaction: fromBase64(base64),
        wallet,
        chain: "solana:mainnet",
      });
      return bs58.encode(signature);
    },
    [wallet, signAndSendTransaction],
  );

  const label =
    user?.email?.address ?? user?.twitter?.username ?? user?.google?.email ?? user?.discord?.username ?? null;

  const value = useMemo<WalletState>(
    () => ({
      configured: true,
      ready: ready && walletsReady,
      address: wallet?.address ?? null,
      label,
      connect: () => login(),
      disconnect: () => logout(),
      send,
    }),
    [ready, walletsReady, wallet?.address, label, login, logout, send],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

const solanaConnectors = typeof window !== "undefined" ? toSolanaWalletConnectors() : undefined;

export function WalletProvider({ children }: { children: ReactNode }) {
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;
  const rpc = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  const wss = process.env.NEXT_PUBLIC_SOLANA_WSS_URL || rpc.replace(/^http/, "ws");

  const rpcs = useMemo(
    () => ({
      "solana:mainnet": { rpc: createSolanaRpc(rpc), rpcSubscriptions: createSolanaRpcSubscriptions(wss) },
    }),
    [rpc, wss],
  );

  if (!appId) return <>{children}</>;

  return (
    <PrivyProvider
      appId={appId}
      clientId={process.env.NEXT_PUBLIC_PRIVY_CLIENT_ID || undefined}
      config={{
        appearance: {
          theme: "dark",
          accentColor: "#ffffff",
          logo: "/assets/img/dice.png",
          landingHeader: "Enter the ARCADES",
          walletChainType: "solana-only",
          walletList: ["phantom", "solflare", "backpack", "detected_solana_wallets"],
        },
        loginMethods: ["wallet", "email", "google", "twitter", "discord"],
        embeddedWallets: { solana: { createOnLogin: "users-without-wallets" }, ethereum: { createOnLogin: "off" } },
        externalWallets: { solana: { connectors: solanaConnectors } },
        solana: { rpcs },
      }}
    >
      <PrivyBridge>{children}</PrivyBridge>
    </PrivyProvider>
  );
}
