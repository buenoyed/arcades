import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { NATIVE_MINT } from "@solana/spl-token";
import BN from "bn.js";
import { PUMP_SDK, bondingCurvePda, feeSharingConfigPda, getBuyTokenAmountFromSolAmount } from "@pump-fun/pump-sdk";
import { CREATOR_LAUNCH_FEE_SOL } from "@/lib/env";
import { LAMPORTS, connection, pump } from "@/lib/solana";
import { SPLIT_SETUP_LAMPORTS, rewardsAddress } from "@/lib/split";

export const MAX_DEV_BUY_SOL = 50;
const TX_LIMIT = 1232;

let lookupCache: { address: string; account: AddressLookupTableAccount; at: number } | null = null;

async function launchLookupTable() {
  const address = process.env.LAUNCH_LOOKUP_TABLE;
  if (!address) return null;
  if (lookupCache?.address === address && Date.now() - lookupCache.at < 10 * 60_000) return lookupCache.account;
  const result = await connection().getAddressLookupTable(new PublicKey(address)).catch(() => null);
  if (!result?.value) return null;
  lookupCache = { address, account: result.value, at: Date.now() };
  return result.value;
}

function computeBudget(units: number) {
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: Number(process.env.PRIORITY_MICROLAMPORTS || 200_000) }),
  ];
}

/** Raw launch instructions: [create, (createAta, buy)?] plus the creator launch fee. */
export async function launchInstructions(input: {
  mint: PublicKey;
  launcher: PublicKey;
  creatorWallet: PublicKey;
  name: string;
  symbol: string;
  uri: string;
  devBuySol: number;
}) {
  const sdk = pump();
  const devBuyLamports = Math.floor(Math.max(0, Math.min(input.devBuySol, MAX_DEV_BUY_SOL)) * LAMPORTS);
  let create: TransactionInstruction[];
  let buy: TransactionInstruction[] = [];

  if (devBuyLamports > 0) {
    const [global, feeConfig] = await Promise.all([sdk.fetchGlobal(), sdk.fetchFeeConfig().catch(() => null)]);
    const solAmount = new BN(devBuyLamports);
    const amount = getBuyTokenAmountFromSolAmount({
      global,
      feeConfig,
      mintSupply: null,
      bondingCurve: null,
      amount: solAmount,
      quoteMint: NATIVE_MINT,
    });
    const [createIx, ...rest] = await PUMP_SDK.createV2AndBuyInstructions({
      global,
      mint: input.mint,
      name: input.name,
      symbol: input.symbol,
      uri: input.uri,
      creator: input.creatorWallet,
      user: input.launcher,
      amount,
      solAmount,
      mayhemMode: false,
    });
    create = [createIx];
    buy = rest;
  } else {
    create = [
      await PUMP_SDK.createV2Instruction({
        mint: input.mint,
        name: input.name,
        symbol: input.symbol,
        uri: input.uri,
        creator: input.creatorWallet,
        user: input.launcher,
        mayhemMode: false,
      }),
    ];
  }

  const extra = [
    SystemProgram.transfer({
      fromPubkey: input.launcher,
      toPubkey: input.creatorWallet,
      lamports: Math.round(CREATOR_LAUNCH_FEE_SOL * LAMPORTS) + SPLIT_SETUP_LAMPORTS,
    }),
  ];
  const rewards = rewardsAddress();
  const [rewardsBalance, rent] = await Promise.all([
    connection().getBalance(rewards).catch(() => 0),
    connection().getMinimumBalanceForRentExemption(0),
  ]);
  if (rewardsBalance < rent) {
    extra.push(SystemProgram.transfer({ fromPubkey: input.launcher, toPubkey: rewards, lamports: rent - rewardsBalance }));
  }
  return { create, buy, extra };
}

function compile(payer: PublicKey, blockhash: string, instructions: TransactionInstruction[], tables: AddressLookupTableAccount[] = []) {
  const message = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions }).compileToV0Message(tables);
  return new VersionedTransaction(message);
}

function fits(tx: VersionedTransaction) {
  try {
    return tx.serialize().length <= TX_LIMIT;
  } catch {
    return false;
  }
}

/**
 * Returns one transaction when everything fits (always without a dev buy, or with a
 * dev buy when LAUNCH_LOOKUP_TABLE is set). Otherwise the dev buy goes in a second
 * transaction that the wallet signs right after the create lands.
 */
export async function buildLaunchTransaction(input: {
  launcher: PublicKey;
  creatorWallet: PublicKey;
  name: string;
  symbol: string;
  uri: string;
  devBuySol: number;
}) {
  const mint = Keypair.generate();
  const { create, buy, extra } = await launchInstructions({ ...input, mint: mint.publicKey });
  const [{ blockhash, lastValidBlockHeight }, table] = await Promise.all([
    connection().getLatestBlockhash("confirmed"),
    launchLookupTable(),
  ]);
  const tables = table ? [table] : [];

  let transactions: VersionedTransaction[];
  const single = compile(input.launcher, blockhash, [...computeBudget(buy.length ? 400_000 : 250_000), ...create, ...buy, ...extra], tables);
  if (fits(single)) {
    transactions = [single];
  } else {
    transactions = [
      compile(input.launcher, blockhash, [...computeBudget(250_000), ...create, ...extra], tables),
      compile(input.launcher, blockhash, [...computeBudget(200_000), ...buy], tables),
    ];
  }
  transactions[0].sign([mint]);

  return {
    mint: mint.publicKey.toBase58(),
    transactions: transactions.map((tx) => Buffer.from(tx.serialize()).toString("base64")),
    lastValidBlockHeight,
  };
}

/** True once the bonding curve exists on-chain with our dedicated wallet (or its fee split) as its creator. */
export async function verifyLaunched(mint: string, creatorWallet: string) {
  const info = await connection().getAccountInfo(bondingCurvePda(mint), "confirmed");
  if (!info) return false;
  const curve = PUMP_SDK.decodeBondingCurveNullable(info);
  if (!curve) return false;
  return curve.creator.toBase58() === creatorWallet || curve.creator.equals(feeSharingConfigPda(new PublicKey(mint)));
}
