/**
 * Checks the Bitrefill setup without spending anything: the key works, both card products
 * exist, and an unpaid SOL invoice comes back with an address and amount we can read.
 * The invoice is never paid and expires on its own.
 *
 *   npx tsx scripts/check-bitrefill.ts [refund-address]
 */
import "./load-env";
import { bitrefillConfigured, createSolInvoice, denominations, giftCardProduct } from "../src/lib/bitrefill";
import type { CardKind } from "../src/lib/cards";

async function main() {
  if (!bitrefillConfigured()) throw new Error("BITREFILL_API_KEY is empty in .env.");
  const refund = process.argv[2] || "11111111111111111111111111111111";
  for (const kind of ["steam", "roblox"] as CardKind[]) {
    const product = giftCardProduct(kind);
    const cards = await denominations(kind);
    if (!cards.length) throw new Error(`${product}: no card values on offer.`);
    console.log(`${product}: ${cards.map((card) => `$${card.value}`).join(", ")}`);
    const invoice = await createSolInvoice(kind, cards[0], refund);
    console.log(`  unpaid invoice ${invoice.id}: $${cards[0].value} card = ${Number(invoice.lamports) / 1e9} SOL to ${invoice.address}`);
  }
  console.log("Bitrefill is ready. Nothing was paid.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
