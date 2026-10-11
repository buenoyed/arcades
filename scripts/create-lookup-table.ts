/**
 * Creates the address lookup table that lets "create + dev buy" fit in ONE transaction.
 *
 *   npx tsx scripts/create-lookup-table.ts --dry          # list addresses + size check, sends nothing
 *   ALT_AUTHORITY_SECRET=<base58 secret of a wallet with ~0.02 SOL> npx tsx scripts/create-lookup-table.ts
 *
 * Then set LAUNCH_LOOKUP_TABLE=<printed address> in the app's env.
 */
import "./load-env";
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
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import bs58 from "bs58";
import { launchInstructions } from "../src/lib/launch";
import { connection, pump } from "../src/lib/solana";

async function sampleKeys() {
  const ixs = await launchInstructions({
    mint: Keypair.generate().publicKey,
    launcher: Keypair.generate().publicKey,
    creatorWallet: Keypair.generate().publicKey,
    name: "Sample",
    symbol: "SAMPLE",
    uri: "https://example.com/m.json",
    devBuySol: 0.1,
  });
  const keys = new Set<string>();
  for (const ix of [...ixs.create, ...ixs.buy]) {
    keys.add(ix.programId.toBase58());
    ix.keys.forEach((meta) => keys.add(meta.pubkey.toBase58()));
  }
  return keys;
}

async function staticAddresses() {
  const [a, b, global] = await Promise.all([sampleKeys(), sampleKeys(), pump().fetchGlobal()]);
  const keys = new Set([...a].filter((key) => b.has(key)));
  [
    ComputeBudgetProgram.programId,
    SystemProgram.programId,
    TOKEN_PROGRAM_ID,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
    global.feeRecipient,
    ...global.feeRecipients,
    ...(global.buybackFeeRecipients ?? []),
  ].forEach((key) => key && !key.equals(PublicKey.default) && keys.add(key.toBase58()));
  return [...keys].map((key) => new PublicKey(key));
}

async function main() {
  const addresses = await staticAddresses();
  console.log(`${addresses.length} static addresses`);

  const fake = new AddressLookupTableAccount({
    key: Keypair.generate().publicKey,
    state: { deactivationSlot: BigInt("18446744073709551615"), lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, authority: undefined, addresses },
  });
  const launcher = Keypair.generate().publicKey;
  const ixs = await launchInstructions({
    mint: Keypair.generate().publicKey,
    launcher,
    creatorWallet: Keypair.generate().publicKey,
    name: "A 32 character long coin name!!!",
    symbol: "TENCHARSXX",
    uri: "https://ipfs.io/ipfs/bafkreib4ndp2b6s7bkjgmtqvmpmryrvzt6dspxzjmkudhr2c3sxkjfsahy",
    devBuySol: 1,
  });
  const all = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 }),
    ...ixs.create,
    ...ixs.buy,
  ];
  const size = (tables: AddressLookupTableAccount[]) => {
    const tx = new VersionedTransaction(
      new TransactionMessage({ payerKey: launcher, recentBlockhash: PublicKey.default.toBase58(), instructions: all }).compileToV0Message(tables),
    );
    try {
      return tx.serialize().length;
    } catch {
      return Infinity;
    }
  };
  console.log(`create+buy size: without table ${size([])} bytes, with table ${size([fake])} bytes (limit 1232)`);

  if (process.argv.includes("--dry")) return;

  const secret = process.env.ALT_AUTHORITY_SECRET;
  if (!secret) throw new Error("Set ALT_AUTHORITY_SECRET to a base58 secret key with ~0.02 SOL.");
  const authority = Keypair.fromSecretKey(bs58.decode(secret));
  const conn = connection();
  const slot = await conn.getSlot("finalized");
  const [createIx, table] = AddressLookupTableProgram.createLookupTable({ authority: authority.publicKey, payer: authority.publicKey, recentSlot: slot });

  const send = async (instructions: TransactionInstruction[]) => {
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash();
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: authority.publicKey, recentBlockhash: blockhash, instructions }).compileToV0Message());
    tx.sign([authority]);
    const signature = await conn.sendTransaction(tx);
    await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
    return signature;
  };

  console.log("creating table", table.toBase58(), await send([createIx]));
  for (let i = 0; i < addresses.length; i += 20) {
    const extend = AddressLookupTableProgram.extendLookupTable({
      lookupTable: table,
      authority: authority.publicKey,
      payer: authority.publicKey,
      addresses: addresses.slice(i, i + 20),
    });
    console.log(`extended ${Math.min(i + 20, addresses.length)}/${addresses.length}`, await send([extend]));
  }
  console.log(`\nDone. Add to your env:\nLAUNCH_LOOKUP_TABLE=${table.toBase58()}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
