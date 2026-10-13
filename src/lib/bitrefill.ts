import type { CardKind } from "@/lib/cards";

const BASE = "https://api.bitrefill.com/v2";

export function bitrefillConfigured() {
  return Boolean(process.env.BITREFILL_API_KEY);
}

export function giftCardProduct(card: CardKind) {
  if (card === "roblox") return process.env.BITREFILL_ROBLOX_PRODUCT || "roblox-usa";
  return process.env.BITREFILL_STEAM_PRODUCT || process.env.BITREFILL_PRODUCT || "steam-usa";
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.BITREFILL_API_KEY}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => null)) as { data?: T; message?: string; error_code?: string } | null;
  if (!res.ok || !body?.data) throw new Error(`Bitrefill ${path} ${res.status}: ${body?.message ?? body?.error_code ?? "no data"}`);
  return body.data;
}

export type Denomination = { packageId: string | null; value: number };

const productCache = new Map<string, { at: number; denominations: Denomination[] }>();

/** Card values on offer, smallest first. Fixed packages when listed, otherwise $5 steps inside the range. */
export async function denominations(card: CardKind): Promise<Denomination[]> {
  const id = giftCardProduct(card);
  const cached = productCache.get(id);
  if (cached && Date.now() - cached.at < 6 * 3600_000) return cached.denominations;
  const product = await call<{
    packages?: Array<{ package_id?: string; id?: string; value: number | string }>;
    range?: { min: number; max: number; step?: number };
  }>(`/products/${encodeURIComponent(id)}`);
  let list: Denomination[] = (product.packages ?? [])
    .map((item) => ({ packageId: item.package_id ?? item.id ?? null, value: Number(item.value) }))
    .filter((item) => Number.isFinite(item.value) && item.value > 0);
  if (!list.length && product.range) {
    const step = Math.max(product.range.step ?? 1, 5);
    for (let value = product.range.min; value <= Math.min(product.range.max, 100); value += step) list.push({ packageId: null, value });
  }
  list = list.sort((a, b) => a.value - b.value);
  productCache.set(id, { at: Date.now(), denominations: list });
  return list;
}

export type SolInvoice = { id: string; address: string; lamports: bigint; orderId: string | null };

/** Bitrefill quotes SOL invoices in lamports (`price: 312090827`); older responses used whole SOL. */
function solLamports(payment: Record<string, unknown>) {
  const currency = String(payment.currency ?? "").toUpperCase();
  const price = Number(payment.price);
  if (currency === "SOL" && Number.isSafeInteger(price) && price >= 1000) return BigInt(price);
  const candidates = [
    currency === "SOL" ? payment.price : undefined,
    payment.altcoin_price,
    payment.amount,
    payment.crypto_amount,
  ];
  for (const value of candidates) {
    const sol = Number(value);
    if (Number.isFinite(sol) && sol > 0 && sol < 1000) return BigInt(Math.ceil(sol * 1e9));
  }
  return null;
}

/** Creates an unpaid invoice payable in SOL. Refunds go back to `refundAddress`. */
export async function createSolInvoice(card: CardKind, denomination: Denomination, refundAddress: string): Promise<SolInvoice> {
  const productId = giftCardProduct(card);
  const product = denomination.packageId
    ? { product_id: productId, package_id: denomination.packageId, quantity: 1 }
    : { product_id: productId, value: denomination.value, quantity: 1 };
  const invoice = await call<{ id: string; payment?: Record<string, unknown>; orders?: Array<{ id: string }> }>("/invoices", {
    method: "POST",
    body: JSON.stringify({ products: [product], payment_method: "solana", refund_address: refundAddress }),
  });
  const payment = invoice.payment ?? {};
  const address = String(payment.address ?? "");
  const lamports = solLamports(payment);
  if (!address || !lamports) throw new Error(`Bitrefill invoice ${invoice.id} has no SOL payment details: ${JSON.stringify(payment)}`);
  return { id: invoice.id, address, lamports, orderId: invoice.orders?.[0]?.id ?? null };
}

export async function invoiceStatus(id: string) {
  return call<{ status: string; orders?: Array<{ id: string; status: string }> }>(`/invoices/${encodeURIComponent(id)}`);
}

export type Redemption = { code: string | null; pin: string | null; link: string | null; instructions: string | null };

export async function orderRedemption(id: string): Promise<{ status: string; redemption: Redemption | null }> {
  const order = await call<{ status: string; redemption_info?: Record<string, unknown> }>(`/orders/${encodeURIComponent(id)}`);
  const info = order.redemption_info;
  const pick = (key: string) => (typeof info?.[key] === "string" && info[key] ? String(info[key]) : null);
  return {
    status: order.status,
    redemption: info ? { code: pick("code"), pin: pick("pin"), link: pick("link"), instructions: pick("instructions") } : null,
  };
}
