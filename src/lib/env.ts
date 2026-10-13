export function appUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://usearcades.fun").replace(/\/$/, "");
}

export function rpcUrl() {
  return process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
}

/** The $ARCADES token's contract address, shown site-wide once set. */
export const TOKEN_CA = process.env.NEXT_PUBLIC_TOKEN_CA || "GXFPrAY5yeyaPx5huiDYudMnRH9LgrdS6325FMZXpump";

/** Paid by the launcher straight into the creator's fee wallet, claimable with the trading fees. */
export const CREATOR_LAUNCH_FEE_SOL = 0.01;
/** Smallest balance (whole tokens) that earns a share of a coin's holder rewards. */
export const MIN_HOLDING_TOKENS = 100_000;
export const REWARDS_ROUND_MINUTES = 10;
