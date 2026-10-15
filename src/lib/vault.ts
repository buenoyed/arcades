import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, writeSync } from "fs";
import { join, resolve } from "path";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

export type VaultRecord = {
  creatorKey: string;
  walletAddress: string;
  encryptedSecretKey: string;
  createdAt: string;
};

function vaultDir() {
  return resolve(process.env.WALLET_VAULT_DIR || "data/wallets");
}

function vaultPath(creatorKey: string) {
  return join(vaultDir(), `${creatorKey.replace(/[^a-zA-Z0-9._-]+/g, "_")}.json`);
}

function writeAtomic(path: string, json: string) {
  mkdirSync(vaultDir(), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  const fd = openSync(tmp, "w", 0o600);
  try {
    writeSync(fd, json);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, path);
}

export function readVault(creatorKey: string): VaultRecord | null {
  const path = vaultPath(creatorKey);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as VaultRecord;
  } catch {
    return null;
  }
}

/** Every wallet in the vault: creator fee wallets, coin gift card wallets and the platform wallet. */
export function listVaults(): VaultRecord[] {
  if (!existsSync(vaultDir())) return [];
  return readdirSync(vaultDir())
    .filter((name) => name.endsWith(".json"))
    .flatMap((name) => {
      try {
        const record = JSON.parse(readFileSync(join(vaultDir(), name), "utf8")) as VaultRecord;
        return record.creatorKey && record.walletAddress && record.encryptedSecretKey ? [record] : [];
      } catch {
        return [];
      }
    });
}

function createVerifiedKeypair() {
  const keypair = Keypair.generate();
  const secret = bs58.encode(keypair.secretKey);
  const encryptedSecretKey = encryptSecret(secret);
  const unlocked = Keypair.fromSecretKey(bs58.decode(decryptSecret(encryptedSecretKey)));
  if (!unlocked.publicKey.equals(keypair.publicKey)) {
    throw new Error("Wallet key failed verification.");
  }
  return { walletAddress: keypair.publicKey.toBase58(), encryptedSecretKey };
}

/** One wallet per creator identity, created once and never replaced. */
export function getOrCreateVault(creatorKey: string): VaultRecord {
  const existing = readVault(creatorKey);
  if (existing?.encryptedSecretKey) return existing;
  const created = createVerifiedKeypair();
  const record: VaultRecord = { creatorKey, ...created, createdAt: new Date().toISOString() };
  writeAtomic(vaultPath(creatorKey), JSON.stringify(record, null, 2));
  return record;
}

export function unlockKeypair(creatorKey: string) {
  const vault = readVault(creatorKey);
  if (!vault) throw new Error("No creator wallet found.");
  const secret = decryptSecret(vault.encryptedSecretKey);
  const keypair = Keypair.fromSecretKey(bs58.decode(secret));
  if (keypair.publicKey.toBase58() !== vault.walletAddress) {
    throw new Error("Creator wallet failed verification.");
  }
  return keypair;
}

export function revealSecret(creatorKey: string) {
  const vault = readVault(creatorKey);
  if (!vault) throw new Error("No creator wallet found.");
  return { walletAddress: vault.walletAddress, secretKey: decryptSecret(vault.encryptedSecretKey) };
}
