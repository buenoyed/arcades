/**
 * Checks the Cryptorefills setup without spending anything or creating an order: the delivery email
 * is set and every $20 card (Steam, Roblox, Fortnite) passes Cryptorefills' product, limit and compliance checks with a SOL price.
 *
 *   npx tsx scripts/check-cryptorefills.ts
 */
import "./load-env";
import { CARD_KINDS } from "../src/lib/cards";
import { CARD_VALUE_USD, cardProduct, cryptorefillsConfigured, validateCard } from "../src/lib/cryptorefills";

async function main() {
  if (!cryptorefillsConfigured()) throw new Error("CRYPTOREFILLS_EMAIL is empty in .env.");
  for (const kind of CARD_KINDS) {
    const lamports = await validateCard(kind);
    console.log(`${cardProduct(kind)}: $${CARD_VALUE_USD} card = ${Number(lamports) / 1e9} SOL`);
  }
  console.log("Cryptorefills is ready. Nothing was paid and no order was created.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
