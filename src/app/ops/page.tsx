import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import { OpsLogin, OpsLogout, OpsWallets, type OpsWallet } from "@/components/ops";
import { formatSol } from "@/lib/format";
import { isOps, opsEnabled } from "@/lib/ops";
import { providerMeta, splitCreatorKey } from "@/lib/providers";
import { connection } from "@/lib/solana";
import { getCreator, getToken } from "@/lib/store";
import { listVaults } from "@/lib/vault";

export const metadata: Metadata = { title: "Ops", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

function describe(key: string): Pick<OpsWallet, "kind" | "label"> {
  if (key === "platform:rewards") return { kind: "Platform", label: "ARCADES platform wallet" };
  if (key.startsWith("rewards:")) {
    const token = getToken(key.slice("rewards:".length));
    return { kind: "Gift card wallet", label: token ? `$${token.symbol} · ${token.name}` : "Gift card wallet" };
  }
  const creator = getCreator(key);
  const parts = splitCreatorKey(key);
  const platform = parts ? providerMeta(parts.provider).label : "Creator";
  return { kind: `${platform} creator fee wallet`, label: creator?.displayName || creator?.handle || key };
}

async function balances(addresses: string[]) {
  const result = new Map<string, number>();
  for (let i = 0; i < addresses.length; i += 100) {
    const chunk = addresses.slice(i, i + 100);
    try {
      const infos = await connection().getMultipleAccountsInfo(chunk.map((address) => new PublicKey(address)));
      chunk.forEach((address, index) => result.set(address, infos[index]?.lamports ?? 0));
    } catch (error) {
      console.error("ops balances failed", error instanceof Error ? error.message : error);
    }
  }
  return result;
}

const ORDER = (wallet: OpsWallet) => (wallet.kind === "Platform" ? 0 : wallet.kind === "Gift card wallet" ? 2 : 1);

export default async function OpsPage() {
  if (!opsEnabled()) notFound();

  if (!(await isOps())) {
    return (
      <section className="section">
        <div className="wrap stack">
          <p className="kicker">OPS</p>
          <h2>Enter the ops phrase</h2>
          <OpsLogin />
        </div>
      </section>
    );
  }

  const vaults = listVaults();
  const lamports = await balances(vaults.map((vault) => vault.walletAddress));
  const wallets: OpsWallet[] = vaults
    .map((vault) => ({
      key: vault.creatorKey,
      address: vault.walletAddress,
      lamports: lamports.has(vault.walletAddress) ? lamports.get(vault.walletAddress)! : null,
      ...describe(vault.creatorKey),
    }))
    .sort((a, b) => ORDER(a) - ORDER(b) || (b.lamports ?? 0) - (a.lamports ?? 0));
  const total = wallets.reduce((sum, wallet) => sum + (wallet.lamports ?? 0), 0);

  return (
    <section className="section">
      <div className="wrap stack" style={{ gap: "2rem" }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <p className="kicker">OPS</p>
            <h2>All wallets</h2>
            <p className="dim" style={{ margin: 0 }}>
              {wallets.length} wallets · {formatSol(total)} total. Balances are wallet SOL only, not unclaimed pump.fun fees.
            </p>
          </div>
          <OpsLogout />
        </div>
        <div className="notice notice--err">
          Anyone with these private keys can take the money in them. Don&apos;t screenshot, share or paste them anywhere
          you don&apos;t trust. This session signs out after 30 minutes.
        </div>
        <OpsWallets wallets={wallets} />
      </div>
    </section>
  );
}
