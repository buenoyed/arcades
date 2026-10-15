import type { CardKind } from "@/lib/cards";

const BASE = "https://api.cryptorefills.com";

/** Every card is this many US dollars, Steam, Roblox and Fortnite alike. */
export const CARD_VALUE_USD = 20;

/** Cryptorefills emails every code here as well as returning it, so it must be an inbox the owner controls. */
function deliveryEmail() {
  return process.env.CRYPTOREFILLS_EMAIL?.trim() || null;
}

export function cryptorefillsConfigured() {
  return Boolean(deliveryEmail());
}

export function cardProduct(card: CardKind) {
  return `cryptorefills:${card}-us-${CARD_VALUE_USD}`;
}

function headers() {
  const partner = process.env.CRYPTOREFILLS_PARTNER_ID?.trim();
  return {
    "Content-Type": "application/json",
    "User-Agent": "arcades/1.0",
    "X-Cr-Version": "arcades-1",
    ...(partner ? { "X-Cr-Application": partner } : {}),
  };
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { ...headers(), ...(init?.headers ?? {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => null)) as T | null;
  if (!res.ok || !body) {
    const detail = body ? JSON.stringify(body).slice(0, 300) : "no body";
    throw new Error(`Cryptorefills ${path} ${res.status}: ${detail}`);
  }
  return body;
}

function orderBody(card: CardKind) {
  const email = deliveryEmail();
  if (!email) throw new Error("CRYPTOREFILLS_EMAIL is not set");
  const delivery =
    card === "steam"
      ? { brand_name: "Steam", country_code: "US", denomination: `${CARD_VALUE_USD} USD`, beneficiary_account: email }
      : {
          brand_name: card === "fortnite" ? "Fortnite" : "Roblox",
          country_code: "US",
          denomination: "range",
          product_value: CARD_VALUE_USD,
          beneficiary_account: email,
        };
  return {
    deliveries: [delivery],
    payment: { type: "via", coin: "SOL", network: "Solana", payment_via: "USER_WALLET" },
    user: { email, has_accepted_newsletter: false },
    lang: "en",
    acquisition: { utm_source: "arcades" },
  };
}

/** "0.209002" SOL to lamports without floating point rounding. */
function toLamports(value: unknown) {
  const text = String(value ?? "").trim();
  const match = /^(\d+)(?:\.(\d{0,9})\d*)?$/.exec(text);
  if (!match) return null;
  const lamports = BigInt(match[1]) * 1_000_000_000n + BigInt((match[2] ?? "").padEnd(9, "0"));
  return lamports > 0n ? lamports : null;
}

type Problem = { problem: string; moreDetails?: unknown };

/** Runs Cryptorefills' product, limit and compliance checks without creating an order. Returns the SOL price. */
export async function validateCard(card: CardKind) {
  const body = await call<{ coin_amount?: string; problems?: Problem[] }>("/v5/orders/validations", {
    method: "POST",
    body: JSON.stringify(orderBody(card)),
  });
  const problems = (body.problems ?? []).map((item) => item.problem);
  if (problems.length) throw new Error(`Cryptorefills won't take this order: ${problems.join(", ")}`);
  const lamports = toLamports(body.coin_amount);
  if (!lamports) throw new Error(`Cryptorefills returned no SOL price: ${JSON.stringify(body).slice(0, 200)}`);
  return lamports;
}

export type CardOrder = { id: string; address: string; lamports: bigint };

/** Creates a real order with a fresh SOL address. Only call this right before paying it. */
export async function createCardOrder(card: CardKind): Promise<CardOrder> {
  const body = await call<Record<string, unknown>>("/v5/orders", { method: "POST", body: JSON.stringify(orderBody(card)) });
  const id = String(body.order_id ?? body.id ?? "");
  const address = String(body.wallet_address ?? "");
  const lamports = toLamports(body.coin_amount);
  if (!id || !address || !lamports) throw new Error(`Cryptorefills order has no SOL payment details: ${JSON.stringify(body).slice(0, 300)}`);
  return { id, address, lamports };
}

export type Redemption = { code: string | null; pin: string | null; link: string | null; instructions: string | null };

const FAILED_STATES = new Set(["Expired", "Canceled", "Cancelled", "PaymentFailed", "PaymentSetupFailed", "Refunded"]);

export async function cardOrderStatus(id: string): Promise<{ state: string; failed: boolean; redemption: Redemption | null }> {
  const body = await call<{ order_state?: string; deliveries?: Array<{ deliverable?: Record<string, unknown> }> }>(
    `/v5/orders/${encodeURIComponent(id)}`,
  );
  const state = String(body.order_state ?? "");
  const deliverable = body.deliveries?.[0]?.deliverable ?? {};
  const text = (key: string) => (typeof deliverable[key] === "string" && deliverable[key] ? String(deliverable[key]).trim() : null);
  const pinCode = text("pin_code");
  const redemption =
    state === "Done" && pinCode
      ? {
          code: /^https?:\/\//i.test(pinCode) ? null : pinCode,
          link: /^https?:\/\//i.test(pinCode) ? pinCode : null,
          pin: text("security_code") ?? text("pin_serial"),
          instructions: null,
        }
      : null;
  return { state, failed: FAILED_STATES.has(state), redemption };
}
