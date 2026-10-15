import {
  AddressLookupTableAccount,
  AddressLookupTableProgram,
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  NATIVE_MINT,
  TOKEN_2022_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import BN from "bn.js";
import { PUMP_SDK, bondingCurvePda, feeSharingConfigPda, getBuyTokenAmountFromSolAmount, type Global } from "@pump-fun/pump-sdk";
import { CREATOR_LAUNCH_FEE_SOL } from "@/lib/env";
import { LAMPORTS, connection, pump } from "@/lib/solana";
import {
  COIN_WALLET_SEED_LAMPORTS,
  CREATOR_SHARE_BPS,
  REWARDS_SHARE_BPS,
  SPLIT_SETUP_LAMPORTS,
  coinRewardsAddress,
  platformAddress,
  platformKeypair,
  sendServerTransaction,
} from "@/lib/split";
import { getLaunchTable, setLaunchTable } from "@/lib/store";

export const MAX_DEV_BUY_SOL = 50;
const TX_LIMIT = 1232;

type BuyBuilder = (params: {
  global: Global;
  mint: PublicKey;
  creator: PublicKey;
  user: PublicKey;
  associatedUser: PublicKey;
  amount: BN;
  solAmount: BN;
  slippage: number;
  tokenProgram: PublicKey;
  mayhemMode: boolean;
}) => Promise<TransactionInstruction>;

/** The SDK's legacy buy builder; public builders assume the curve creator is a wallet, not a sharing config. */
const buyInstruction = (PUMP_SDK as unknown as { buyInstruction: BuyBuilder }).buyInstruction.bind(PUMP_SDK);

function computeBudget(units: number) {
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: Number(process.env.PRIORITY_MICROLAMPORTS || 200_000) }),
  ];
}

/**
 * The launch: create_v2 with the creator's fee wallet as creator and the launch fee. Steam,
 * Roblox and Fortnite coins also get the locked 50/50 holder split in the same instruction list, so they never
 * trade without it, and their dev buy trades against the sharing config's vault. Without
 * `rewards`, the creator keeps 100% of fees.
 */
export async function launchInstructions(input: {
  mint: PublicKey;
  launcher: PublicKey;
  creatorWallet: PublicKey;
  rewards: PublicKey | null;
  name: string;
  symbol: string;
  uri: string;
  devBuySol: number;
  global?: Global;
}) {
  const devBuyLamports = Math.floor(Math.max(0, Math.min(input.devBuySol, MAX_DEV_BUY_SOL)) * LAMPORTS);
  const create = [
    await PUMP_SDK.createV2Instruction({
      mint: input.mint,
      name: input.name,
      symbol: input.symbol,
      uri: input.uri,
      creator: input.creatorWallet,
      user: input.launcher,
      mayhemMode: false,
    }),
    SystemProgram.transfer({
      fromPubkey: input.launcher,
      toPubkey: input.creatorWallet,
      lamports: Math.round(CREATOR_LAUNCH_FEE_SOL * LAMPORTS) + (input.rewards ? SPLIT_SETUP_LAMPORTS : 0),
    }),
  ];
  if (input.rewards) {
    create.push(
      SystemProgram.transfer({ fromPubkey: input.launcher, toPubkey: input.rewards, lamports: COIN_WALLET_SEED_LAMPORTS }),
      await PUMP_SDK.createFeeSharingConfig({ creator: input.creatorWallet, mint: input.mint, pool: null }),
      await PUMP_SDK.updateFeeShares({
        authority: input.creatorWallet,
        mint: input.mint,
        currentShareholders: [input.creatorWallet],
        newShareholders: [
          { address: input.creatorWallet, shareBps: CREATOR_SHARE_BPS },
          { address: input.rewards, shareBps: REWARDS_SHARE_BPS },
        ],
        bondingCurveComplete: false,
      }),
    );
  }

  let buy: TransactionInstruction[] = [];
  if (devBuyLamports > 0) {
    const sdk = pump();
    const [global, feeConfig] = await Promise.all([input.global ?? sdk.fetchGlobal(), sdk.fetchFeeConfig().catch(() => null)]);
    const solAmount = new BN(devBuyLamports);
    const amount = getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: null, bondingCurve: null, amount: solAmount, quoteMint: NATIVE_MINT });
    const associatedUser = getAssociatedTokenAddressSync(input.mint, input.launcher, true, TOKEN_2022_PROGRAM_ID);
    buy = [
      createAssociatedTokenAccountIdempotentInstruction(input.launcher, associatedUser, input.launcher, input.mint, TOKEN_2022_PROGRAM_ID),
      await buyInstruction({
        global,
        mint: input.mint,
        creator: input.rewards ? feeSharingConfigPda(input.mint) : input.creatorWallet,
        user: input.launcher,
        associatedUser,
        amount,
        solAmount,
        slippage: 1,
        tokenProgram: TOKEN_2022_PROGRAM_ID,
        mayhemMode: false,
      }),
    ];
  }
  return { create, buy };
}

function accountsOf(instructions: TransactionInstruction[]) {
  const keys = new Set<string>();
  for (const ix of instructions) {
    keys.add(ix.programId.toBase58());
    for (const key of ix.keys) keys.add(key.pubkey.toBase58());
  }
  return keys;
}

/** Accounts every launch uses (programs, pump globals): what the lookup table holds. */
async function sharedLaunchAccounts() {
  const global = await pump().fetchGlobal();
  const sample = async () => {
    const { create, buy } = await launchInstructions({
      mint: Keypair.generate().publicKey,
      launcher: Keypair.generate().publicKey,
      creatorWallet: Keypair.generate().publicKey,
      rewards: Keypair.generate().publicKey,
      name: "A",
      symbol: "A",
      uri: "A",
      devBuySol: 0.01,
      global,
    });
    return accountsOf([...computeBudget(1), ...create, ...buy]);
  };
  const [first, second] = await Promise.all([sample(), sample()]);
  const feeRecipients = new Set([global.feeRecipient, ...(global.feeRecipients ?? [])].map((key) => key.toBase58()));
  return [...first].filter((key) => second.has(key) && !feeRecipients.has(key)).map((key) => new PublicKey(key));
}

let tableCache: { account: AddressLookupTableAccount; at: number } | null = null;
let tableWarned = false;

async function launchTable() {
  const address = getLaunchTable();
  if (!address) return null;
  if (tableCache?.account.key.toBase58() === address && Date.now() - tableCache.at < 10 * 60_000) return tableCache.account;
  const result = await connection().getAddressLookupTable(new PublicKey(address)).catch(() => null);
  if (!result?.value) return null;
  tableCache = { account: result.value, at: Date.now() };
  return result.value;
}

/** pump.fun lookup table rent for ~25 addresses, plus fees. */
export const LAUNCH_TABLE_LAMPORTS = 8_000_000;

/**
 * Creates (once) and tops up the lookup table that lets the launch and its fee split fit in
 * one transaction. The platform wallet pays and owns it. Returns false when it can't afford it yet.
 */
export async function ensureLaunchTable(freeLamports: bigint) {
  const conn = connection();
  const rewards = platformKeypair();
  const wanted = await sharedLaunchAccounts();
  let table = await launchTable();

  if (!table) {
    if (freeLamports < BigInt(LAUNCH_TABLE_LAMPORTS)) return false;
    const slot = await conn.getSlot("finalized");
    const [createIx, address] = AddressLookupTableProgram.createLookupTable({ authority: rewards.publicKey, payer: rewards.publicKey, recentSlot: slot });
    await sendServerTransaction(rewards, [
      createIx,
      AddressLookupTableProgram.extendLookupTable({ authority: rewards.publicKey, payer: rewards.publicKey, lookupTable: address, addresses: wanted.slice(0, 20) }),
    ]);
    setLaunchTable(address.toBase58());
    tableCache = null;
    table = null;
  }

  const address = new PublicKey(getLaunchTable()!);
  const current = new Set((table ?? (await launchTable()))?.state.addresses.map((key) => key.toBase58()) ?? wanted.slice(0, 20).map((key) => key.toBase58()));
  const missing = wanted.filter((key) => !current.has(key.toBase58()));
  const extendCost = BigInt(missing.length * 250_000 + 10_000);
  if (missing.length && freeLamports < extendCost) {
    if (!tableWarned) {
      tableWarned = true;
      console.warn(
        `launch table is missing ${missing.length} accounts (launches still work, sometimes as 2 transactions). ` +
          `Send ${(Number(extendCost) / 1e9).toFixed(4)} SOL to the platform wallet ${rewards.publicKey.toBase58()} to add them.`,
      );
    }
    return true;
  }
  for (let i = 0; i < missing.length; i += 20) {
    await sendServerTransaction(rewards, [
      AddressLookupTableProgram.extendLookupTable({ authority: rewards.publicKey, payer: rewards.publicKey, lookupTable: address, addresses: missing.slice(i, i + 20) }),
    ]);
    tableCache = null;
  }
  return true;
}

export async function hasLaunchTable() {
  return Boolean(await launchTable());
}

/**
 * First launch only: a transaction that creates the lookup table, paid by the launcher and
 * owned by the platform wallet (which co-signs here).
 */
export async function buildLaunchTableSetup(launcher: PublicKey) {
  const conn = connection();
  const rewards = platformKeypair();
  const [wanted, slot, { blockhash }] = await Promise.all([sharedLaunchAccounts(), conn.getSlot("finalized"), conn.getLatestBlockhash("confirmed")]);
  const [createIx, address] = AddressLookupTableProgram.createLookupTable({ authority: rewards.publicKey, payer: launcher, recentSlot: slot });
  const extendIx = AddressLookupTableProgram.extendLookupTable({ authority: rewards.publicKey, payer: launcher, lookupTable: address, addresses: wanted });
  const tx = compile(launcher, blockhash, [...computeBudget(60_000), createIx, extendIx], []);
  tx.sign([rewards]);
  return { table: address.toBase58(), transaction: Buffer.from(tx.serialize()).toString("base64") };
}

/** Records a launcher-created table once it's on-chain, owned by the platform wallet and complete. */
export async function adoptLaunchTable(address: string) {
  if (await launchTable()) return true;
  const wanted = await sharedLaunchAccounts();
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const result = await connection().getAddressLookupTable(new PublicKey(address)).catch(() => null);
    const table = result?.value;
    if (table) {
      const held = new Set(table.state.addresses.map((key) => key.toBase58()));
      const ownedByUs = table.state.authority?.equals(platformAddress());
      if (!ownedByUs || !wanted.every((key) => held.has(key.toBase58()))) return false;
      setLaunchTable(address);
      tableCache = null;
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return false;
}

function compile(payer: PublicKey, blockhash: string, instructions: TransactionInstruction[], tables: AddressLookupTableAccount[]) {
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

export class LaunchesPausedError extends Error {
  constructor() {
    super("Launches open in a few minutes while ARCADES finishes a one-time setup. Try again soon.");
  }
}

/**
 * Builds the launch, already signed by the mint and, for holder-reward coins, the creator's fee
 * wallet (for the split). One transaction when the dev buy fits, otherwise the dev buy follows in a second.
 */
export async function buildLaunchTransaction(input: {
  mint: Keypair;
  launcher: PublicKey;
  creatorWallet: Keypair;
  holderRewards: boolean;
  name: string;
  symbol: string;
  uri: string;
  devBuySol: number;
}) {
  const conn = connection();
  const mint = input.mint;
  const rewards = input.holderRewards ? coinRewardsAddress(mint.publicKey.toBase58()) : null;
  const [{ create, buy }, { blockhash, lastValidBlockHeight }, table] = await Promise.all([
    launchInstructions({ ...input, creatorWallet: input.creatorWallet.publicKey, rewards, mint: mint.publicKey }),
    conn.getLatestBlockhash("confirmed"),
    launchTable(),
  ]);
  if (!table) throw new LaunchesPausedError();
  const tables = [table];

  let transactions: VersionedTransaction[];
  const single = compile(input.launcher, blockhash, [...computeBudget(buy.length ? 500_000 : 350_000), ...create, ...buy], tables);
  if (fits(single)) {
    transactions = [single];
  } else {
    const first = compile(input.launcher, blockhash, [...computeBudget(350_000), ...create], tables);
    if (!fits(first)) throw new Error("Name or link too long to fit the launch. Shorten the name.");
    transactions = [first, compile(input.launcher, blockhash, [...computeBudget(200_000), ...buy], tables)];
  }
  transactions[0].sign(rewards ? [mint, input.creatorWallet] : [mint]);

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
