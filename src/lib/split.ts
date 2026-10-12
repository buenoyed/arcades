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
import { connection, pump } from "@/lib/solana";
import { getToken, updateToken, type TokenRecord } from "@/lib/store";
import { getOrCreateVault, unlockKeypair } from "@/lib/vault";

export const CREATOR_SHARE_BPS = 5000;
export const REWARDS_SHARE_BPS = 10_000 - CREATOR_SHARE_BPS;

/** pump.fun sharing-config rent (5,852,160 lamports) plus the setup transaction's fee. */
export const SPLIT_SETUP_LAMPORTS = 6_000_000;

const REWARDS_VAULT = "platform:rewards";
const WORKER_PRIORITY = 50_000;

export function rewardsAddress() {
  return new PublicKey(getOrCreateVault(REWARDS_VAULT).walletAddress);
}

export function rewardsKeypair() {
  getOrCreateVault(REWARDS_VAULT);
  return unlockKeypair(REWARDS_VAULT);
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
 * Points the coin's creator fees at a pump.fun sharing config: 50% to the creator's
 * fee wallet, 50% to the ARCADES rewards wallet. Setting the shares once revokes the
 * admin, so the split is locked for good. New launches prepay the setup into the
 * creator wallet; older coins are funded by the rewards wallet.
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

  const curveInfo = await conn.getAccountInfo(bondingCurvePda(mint), "confirmed");
  if (!curveInfo) throw new Error("Bonding curve not found.");
  const curve = PUMP_SDK.decodeBondingCurve(curveInfo);
  const creator = unlockKeypair(token.creatorKey);
  if (!curve.creator.equals(creator.publicKey)) throw new Error("Coin creator is not the ARCADES fee wallet.");

  const rewards = rewardsKeypair();
  const [creatorBalance, rent] = await Promise.all([conn.getBalance(creator.publicKey), conn.getMinimumBalanceForRentExemption(0)]);
  const selfFunded = Boolean(token.splitPrefunded) && creatorBalance >= SPLIT_SETUP_LAMPORTS + rent;
  const payer = selfFunded ? creator : rewards;

  const instructions: TransactionInstruction[] = [...budget(curve.complete ? 400_000 : 250_000)];
  if (!selfFunded) {
    instructions.push(SystemProgram.transfer({ fromPubkey: rewards.publicKey, toPubkey: creator.publicKey, lamports: SPLIT_SETUP_LAMPORTS }));
  }
  instructions.push(
    await PUMP_SDK.sweepCreatorFeeInstruction({ payer: payer.publicKey, mint, creator: creator.publicKey, quoteMint: NATIVE_MINT }),
  );
  const pool = curve.complete ? canonicalPumpPoolPda(mint) : null;
  if (pool) {
    instructions.push(
      await PUMP_SDK.sweepPoolCreatorFeeInstruction({ payer: payer.publicKey, mint, coinCreator: creator.publicKey, quoteMint: NATIVE_MINT }),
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
        { address: rewards.publicKey, shareBps: REWARDS_SHARE_BPS },
      ],
      bondingCurveComplete: curve.complete,
    }),
  );

  const signature = await sendServerTransaction(payer, instructions, [creator, rewards]);
  return updateToken(token.mint, { split: { config: config.toBase58(), signature, at: new Date().toISOString() } });
}

/**
 * Pays out a coin's accumulated creator fees to both shareholders (permissionless).
 * Returns the lamports the rewards wallet received net of the network fee it paid,
 * or 0n when there was nothing worth sending.
 */
export async function distributeSplit(mint: string, minLamports: number) {
  const conn = connection();
  const rewards = rewardsKeypair();
  const mintKey = new PublicKey(mint);
  const min = await pump().getMinimumDistributableFee(mintKey, rewards.publicKey);
  const distributable = BigInt(min.distributableFees.toString());
  if (!min.canDistribute || distributable < BigInt(minLamports)) return 0n;

  const { instructions } = await pump().buildDistributeCreatorFeesInstructions(mintKey, { payer: rewards.publicKey });
  const signature = await sendServerTransaction(rewards, [...budget(400_000), ...instructions]);

  const tx = await conn.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  if (!tx?.meta) return (distributable * BigInt(REWARDS_SHARE_BPS)) / 10_000n;
  const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta.loadedAddresses });
  let index = -1;
  for (let i = 0; i < keys.length; i += 1) if (keys.get(i)?.equals(rewards.publicKey)) index = i;
  if (index < 0) return 0n;
  const received = BigInt(tx.meta.postBalances[index]) - BigInt(tx.meta.preBalances[index]);
  return received > 0n ? received : 0n;
}
