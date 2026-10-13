import {
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { NATIVE_MINT } from "@solana/spl-token";
import { PUMP_SDK, bondingCurvePda, canonicalPumpPoolPda, feeSharingConfigPda } from "@pump-fun/pump-sdk";
import { cardForCreatorKey } from "@/lib/cards";
import { connection, pump } from "@/lib/solana";
import { getToken, updateToken, type TokenRecord } from "@/lib/store";
import { getOrCreateVault, readVault, unlockKeypair } from "@/lib/vault";

export const CREATOR_SHARE_BPS = 5000;
export const REWARDS_SHARE_BPS = 10_000 - CREATOR_SHARE_BPS;

/** pump.fun sharing-config rent (5,852,160 lamports) plus the setup transaction's fee. */
export const SPLIT_SETUP_LAMPORTS = 6_000_000;
/** Opens a coin's rewards wallet: rent (890,880) plus room to pay its own network fees. */
export const COIN_WALLET_SEED_LAMPORTS = 2_000_000;
/** Kept in a coin's rewards wallet at all times; everything above it is prize money. */
export const COIN_WALLET_RESERVE_LAMPORTS = 1_500_000n;

/** ARCADES' own wallet: owns the launch lookup table and funds moving older coins over. */
const PLATFORM_VAULT = "platform:rewards";
const WORKER_PRIORITY = 50_000;

export function platformAddress() {
  return new PublicKey(getOrCreateVault(PLATFORM_VAULT).walletAddress);
}

export function platformKeypair() {
  getOrCreateVault(PLATFORM_VAULT);
  return unlockKeypair(PLATFORM_VAULT);
}

const coinVault = (mint: string) => `rewards:${mint}`;

/** Each Steam or Roblox coin's own gift card wallet: receives the holder 50% and pays for that coin's cards. */
export function coinRewardsAddress(mint: string) {
  return new PublicKey(getOrCreateVault(coinVault(mint)).walletAddress);
}

export function existingCoinRewardsAddress(mint: string) {
  const vault = readVault(coinVault(mint));
  return vault ? vault.walletAddress : null;
}

export function coinRewardsKeypair(mint: string) {
  getOrCreateVault(coinVault(mint));
  return unlockKeypair(coinVault(mint));
}

function budget(units: number) {
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: WORKER_PRIORITY }),
  ];
}

export async function sendServerTransaction(payer: Keypair, instructions: TransactionInstruction[], signers: Keypair[] = []) {
  const conn = connection();
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const message = new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: blockhash, instructions }).compileToV0Message();
  const tx = new VersionedTransaction(message);
  tx.sign([payer, ...signers.filter((item) => !item.publicKey.equals(payer.publicKey))]);
  const signature = await conn.sendTransaction(tx, { maxRetries: 3 });
  const result = await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
  if (result.value.err) throw new Error(`Transaction failed: ${JSON.stringify(result.value.err)}`);
  return signature;
}

export async function readSplit(mint: string) {
  const info = await connection().getAccountInfo(feeSharingConfigPda(new PublicKey(mint)), "confirmed");
  return info ? PUMP_SDK.decodeSharingConfig(info) : null;
}

/**
 * Records a split made at launch, or moves an older coin onto one: 50% to the creator's fee
 * wallet, 50% to the coin's own rewards wallet, locked by the first share update. The
 * platform wallet pays for older coins.
 */
export async function setupSplit(token: TokenRecord) {
  const conn = connection();
  const mint = new PublicKey(token.mint);
  const config = feeSharingConfigPda(mint);

  const existing = await readSplit(token.mint);
  if (existing) {
    updateToken(token.mint, { split: { config: config.toBase58(), signature: token.split?.signature ?? "", at: new Date().toISOString() } });
    return getToken(token.mint);
  }
  if (!cardForCreatorKey(token.creatorKey)) return token;

  const curveInfo = await conn.getAccountInfo(bondingCurvePda(mint), "confirmed");
  if (!curveInfo) throw new Error("Bonding curve not found.");
  const curve = PUMP_SDK.decodeBondingCurve(curveInfo);
  const creator = unlockKeypair(token.creatorKey);
  if (!curve.creator.equals(creator.publicKey)) throw new Error("Coin creator is not the ARCADES fee wallet.");

  const platform = platformKeypair();
  const coinWallet = coinRewardsAddress(token.mint);
  const instructions: TransactionInstruction[] = [
    ...budget(curve.complete ? 400_000 : 250_000),
    SystemProgram.transfer({ fromPubkey: platform.publicKey, toPubkey: creator.publicKey, lamports: SPLIT_SETUP_LAMPORTS }),
    SystemProgram.transfer({ fromPubkey: platform.publicKey, toPubkey: coinWallet, lamports: COIN_WALLET_SEED_LAMPORTS }),
    await PUMP_SDK.sweepCreatorFeeInstruction({ payer: platform.publicKey, mint, creator: creator.publicKey, quoteMint: NATIVE_MINT }),
  ];
  const pool = curve.complete ? canonicalPumpPoolPda(mint) : null;
  if (pool) {
    instructions.push(
      await PUMP_SDK.sweepPoolCreatorFeeInstruction({ payer: platform.publicKey, mint, coinCreator: creator.publicKey, quoteMint: NATIVE_MINT }),
    );
  }
  instructions.push(
    await PUMP_SDK.createFeeSharingConfig({ creator: creator.publicKey, mint, pool }),
    await PUMP_SDK.updateFeeShares({
      authority: creator.publicKey,
      mint,
      currentShareholders: [creator.publicKey],
      newShareholders: [
        { address: creator.publicKey, shareBps: CREATOR_SHARE_BPS },
        { address: coinWallet, shareBps: REWARDS_SHARE_BPS },
      ],
      bondingCurveComplete: curve.complete,
    }),
  );

  const signature = await sendServerTransaction(platform, instructions, [creator]);
  return updateToken(token.mint, { split: { config: config.toBase58(), signature, at: new Date().toISOString() } });
}

/**
 * Pays out a coin's accumulated creator fees to both shareholders (permissionless). The
 * coin's rewards wallet pays the network fee. Returns what that wallet gained, net of it.
 */
export async function distributeSplit(mint: string, minLamports: number) {
  const conn = connection();
  const wallet = coinRewardsKeypair(mint);
  const mintKey = new PublicKey(mint);
  const min = await pump().getMinimumDistributableFee(mintKey, wallet.publicKey);
  const distributable = BigInt(min.distributableFees.toString());
  if (!min.canDistribute || distributable < BigInt(minLamports)) return 0n;

  const before = BigInt(await conn.getBalance(wallet.publicKey, "confirmed"));
  const { instructions } = await pump().buildDistributeCreatorFeesInstructions(mintKey, { payer: wallet.publicKey });
  await sendServerTransaction(wallet, [...budget(400_000), ...instructions]);
  const after = BigInt(await conn.getBalance(wallet.publicKey, "confirmed"));
  return after > before ? after - before : 0n;
}

/**
 * Coins outside Steam and Roblox have no holder cards, but older ones already have a locked
 * split. Their rewards wallet passes its half on to the creator's fee wallet, so the creator gets 100%.
 */
export async function forwardToCreator(token: TokenRecord, minLamports: number) {
  const conn = connection();
  const wallet = coinRewardsKeypair(token.mint);
  const balance = BigInt(await conn.getBalance(wallet.publicKey, "confirmed"));
  const amount = balance - COIN_WALLET_RESERVE_LAMPORTS;
  if (amount < BigInt(minLamports)) return 0n;
  await sendServerTransaction(wallet, [
    SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: new PublicKey(token.creatorWallet), lamports: amount }),
  ]);
  return amount;
}
