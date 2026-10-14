import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  ACCOUNT_SIZE,
  NATIVE_MINT,
  TOKEN_PROGRAM_ID,
  createCloseAccountInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { feeSharingConfigPda } from "@pump-fun/pump-sdk";
import { coinCreatorVaultAtaPda, coinCreatorVaultAuthorityPda } from "@pump-fun/pump-swap-sdk";
import { cardForCreatorKey } from "@/lib/cards";
import { confirmSignature, connection, pump } from "@/lib/solana";
import { COIN_WALLET_RESERVE_LAMPORTS, CREATOR_SHARE_BPS, existingCoinRewardsAddress } from "@/lib/split";
import type { TokenRecord } from "@/lib/store";
import { unlockKeypair } from "@/lib/vault";

const TX_FEE = 5_000;
/** Rent for a 0-byte account; always stays in the fee wallet. */
const WALLET_RENT_LAMPORTS = 890_880;

export type CreatorBalances = {
  curveLamports: number;
  ammLamports: number;
  walletLamports: number;
  claimableLamports: number;
  /** The creator's share of fees still in fee-split vaults; paid into the fee wallet every payout round. */
  pendingSplitLamports: number;
};

function ammVaultAta(creator: PublicKey) {
  return coinCreatorVaultAtaPda(coinCreatorVaultAuthorityPda(creator), NATIVE_MINT, TOKEN_PROGRAM_ID);
}

async function ammVaultLamports(creator: PublicKey) {
  const ata = ammVaultAta(creator);
  const info = await connection().getAccountInfo(ata);
  if (!info) return { exists: false, lamports: 0 };
  const balance = await connection().getTokenAccountBalance(ata).catch(() => null);
  return { exists: true, lamports: Number(balance?.value.amount ?? 0) };
}

/** The creator's share of a coin's split vault: half for Steam and Roblox coins, all of it for older coins whose holder half is forwarded. */
async function pendingFromSplit(token: TokenRecord) {
  const vault = await pump()
    .getCreatorVaultBalance(feeSharingConfigPda(new PublicKey(token.mint)))
    .then((value) => value.toNumber())
    .catch(() => 0);
  if (cardForCreatorKey(token.creatorKey)) return Math.floor((vault * CREATOR_SHARE_BPS) / 10_000);
  const rewards = existingCoinRewardsAddress(token.mint);
  const forwarding = rewards ? await connection().getBalance(new PublicKey(rewards)).catch(() => 0) : 0;
  return vault + Math.max(0, forwarding - Number(COIN_WALLET_RESERVE_LAMPORTS));
}

const balanceCache = globalThis as unknown as { __arcadesBalances?: Map<string, { at: number; value: Promise<CreatorBalances> }> };

/** Cached for a few seconds so busy pages don't re-read the same vaults on every view. */
export function creatorBalances(walletAddress: string, tokens: TokenRecord[] = []): Promise<CreatorBalances> {
  const cache = (balanceCache.__arcadesBalances ??= new Map());
  const key = `${walletAddress}:${tokens.filter((token) => token.split).map((token) => token.mint).join(",")}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 20_000) return hit.value;
  const value = readCreatorBalances(walletAddress, tokens);
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return value;
}

export function forgetCreatorBalances(walletAddress: string) {
  for (const key of balanceCache.__arcadesBalances?.keys() ?? []) {
    if (key.startsWith(`${walletAddress}:`)) balanceCache.__arcadesBalances!.delete(key);
  }
}

async function readCreatorBalances(walletAddress: string, tokens: TokenRecord[]): Promise<CreatorBalances> {
  const creator = new PublicKey(walletAddress);
  const [curve, amm, wallet, pending] = await Promise.all([
    pump().getCreatorVaultBalance(creator).then((value) => value.toNumber()).catch(() => 0),
    ammVaultLamports(creator).catch(() => ({ exists: false, lamports: 0 })),
    connection().getBalance(creator).catch(() => 0),
    Promise.all(tokens.filter((token) => token.split).map(pendingFromSplit)),
  ]);
  return {
    curveLamports: curve,
    ammLamports: amm.lamports,
    walletLamports: wallet,
    claimableLamports: curve + amm.lamports + Math.max(0, wallet - WALLET_RENT_LAMPORTS),
    pendingSplitLamports: pending.reduce((sum, value) => sum + value, 0),
  };
}

/**
 * One transaction, paid by the claimer's own wallet:
 * 1. tops the creator wallet up to rent-exempt if it is empty (pump pays fees into it),
 * 2. collects bonding-curve fees and, once graduated, PumpSwap fees into the creator wallet,
 * 3. sends everything above the rent reserve to `destination`.
 * The server partially signs with the creator key; the claimer signs as fee payer.
 */
export async function buildClaimTransaction(creatorKey: string, walletAddress: string, destination: PublicKey) {
  const conn = connection();
  const creator = new PublicKey(walletAddress);
  const { instructions, payout } = await buildClaimInstructions(walletAddress, destination);

  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const message = new TransactionMessage({
    payerKey: destination,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message();
  const transaction = new VersionedTransaction(message);
  const keypair = unlockKeypair(creatorKey);
  if (!keypair.publicKey.equals(creator)) throw new Error("Creator wallet mismatch.");
  transaction.sign([keypair]);

  return {
    transaction: Buffer.from(transaction.serialize()).toString("base64"),
    lastValidBlockHeight,
    payoutLamports: payout,
  };
}

export async function buildClaimInstructions(walletAddress: string, destination: PublicKey) {
  const conn = connection();
  const creator = new PublicKey(walletAddress);
  const [reserve, ataRent, curveBn, amm, walletLamports] = await Promise.all([
    conn.getMinimumBalanceForRentExemption(0),
    conn.getMinimumBalanceForRentExemption(ACCOUNT_SIZE),
    pump().getCreatorVaultBalance(creator),
    ammVaultLamports(creator),
    conn.getBalance(creator),
  ]);
  const curveLamports = curveBn.toNumber();
  const ammLamports = amm.exists ? amm.lamports : 0;

  if (curveLamports + ammLamports + Math.max(0, walletLamports - reserve) <= TX_FEE) {
    throw new Error("Nothing to claim yet.");
  }

  const instructions: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: Number(process.env.PRIORITY_MICROLAMPORTS || 200_000) }),
  ];

  let balanceAfter = walletLamports;
  if (walletLamports < reserve) {
    instructions.push(
      SystemProgram.transfer({ fromPubkey: destination, toPubkey: creator, lamports: reserve - walletLamports }),
    );
    balanceAfter = reserve;
  }

  const collect = await pump().collectCoinCreatorFeeInstructions(creator, destination);
  if (curveLamports > 0) {
    instructions.push(collect[0]);
    balanceAfter += curveLamports;
  }

  if (amm.exists && ammLamports > 0) {
    instructions.push(...collect.slice(1));
    const creatorWsol = getAssociatedTokenAddressSync(NATIVE_MINT, creator, true, TOKEN_PROGRAM_ID);
    const wsolInfo = await conn.getAccountInfo(creatorWsol);
    const wsolExisting = wsolInfo ? Number((await conn.getTokenAccountBalance(creatorWsol)).value.amount) : 0;
    instructions.push(createCloseAccountInstruction(creatorWsol, creator, creator));
    balanceAfter += ammLamports + wsolExisting + (wsolInfo?.lamports ? wsolInfo.lamports - wsolExisting : ataRent);
  }

  const payout = balanceAfter - reserve;
  if (payout <= 0) throw new Error("Nothing to claim yet.");
  instructions.push(SystemProgram.transfer({ fromPubkey: creator, toPubkey: destination, lamports: payout }));
  return { instructions, payout };
}

/**
 * Sends what sits in the creator wallet to `destination`; the creator wallet pays the fee.
 * The rent reserve stays so the wallet remains a valid fee-split recipient.
 */
export async function withdrawCreatorWallet(creatorKey: string, walletAddress: string, destination: PublicKey) {
  const conn = connection();
  const creator = new PublicKey(walletAddress);
  const [balance, reserve] = await Promise.all([conn.getBalance(creator), conn.getMinimumBalanceForRentExemption(0)]);
  const amount = balance - TX_FEE - reserve;
  if (amount <= 0) throw new Error("The creator wallet is empty.");

  const keypair = unlockKeypair(creatorKey);
  if (!keypair.publicKey.equals(creator)) throw new Error("Creator wallet mismatch.");
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const message = new TransactionMessage({
    payerKey: creator,
    recentBlockhash: blockhash,
    instructions: [SystemProgram.transfer({ fromPubkey: creator, toPubkey: destination, lamports: amount })],
  }).compileToV0Message();
  const transaction = new VersionedTransaction(message);
  transaction.sign([keypair]);
  const signature = await conn.sendTransaction(transaction, { maxRetries: 3 });
  await confirmSignature(signature, lastValidBlockHeight).catch((error) => {
    throw new Error(String(error?.message).startsWith("Transaction failed") ? "Withdraw failed on-chain." : error.message);
  });
  forgetCreatorBalances(walletAddress);
  return { signature, lamports: amount };
}

export async function confirmedSignature(signature: string) {
  const status = await connection().getSignatureStatus(signature, { searchTransactionHistory: true });
  const value = status.value;
  return Boolean(value && !value.err && (value.confirmationStatus === "confirmed" || value.confirmationStatus === "finalized"));
}
