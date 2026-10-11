export function appUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://usearcades.fun").replace(/\/$/, "");
}

export function rpcUrl() {
  return process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
}

export function launchFeeLamports() {
  const value = Number(process.env.LAUNCH_FEE_LAMPORTS || 0);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function treasuryAddress() {
  return process.env.TREASURY_ADDRESS || "";
}
