export type CardKind = "steam" | "roblox" | "fortnite";

export const CARD_KINDS: CardKind[] = ["steam", "roblox", "fortnite"];

export const CARDS: Record<CardKind, { label: string; name: string; redeemUrl: string; redeemLabel: string; redeemHint: string }> = {
  steam: {
    label: "Steam",
    name: "Steam USD gift card",
    redeemUrl: "https://store.steampowered.com/account/redeemwalletcode",
    redeemLabel: "Redeem on Steam",
    redeemHint: "Paste the code into Steam's Redeem a Steam Gift Card page.",
  },
  roblox: {
    label: "Roblox",
    name: "Roblox USD gift card",
    redeemUrl: "https://www.roblox.com/redeem",
    redeemLabel: "Redeem on Roblox",
    redeemHint: "Enter the PIN at roblox.com/redeem in a browser. It doesn't work in the Roblox app.",
  },
  fortnite: {
    label: "Fortnite",
    name: "Fortnite USD gift card",
    redeemUrl: "https://www.epicgames.com/redeem",
    redeemLabel: "Redeem on Epic Games",
    redeemHint: "Enter the PIN at epicgames.com/redeem. It adds the value to your Epic account for V-Bucks and more.",
  },
};

/** Platforms whose coins split fees 50/50 with holders. Every other platform's creator keeps 100%. */
const BY_PROVIDER: Record<string, CardKind> = { steam: "steam", steamuser: "steam", roblox: "roblox", fortnite: "fortnite" };

export function cardForProvider(provider: string | null | undefined): CardKind | null {
  return (provider && BY_PROVIDER[provider]) || null;
}

export function splitText(card: CardKind | null, who = "you") {
  return card ? `50% to ${who} · 50% buys ${CARDS[card].name}s for holders` : `100% to ${who}`;
}

export function cardForCreatorKey(key: string) {
  return cardForProvider(key.slice(0, key.indexOf(":")));
}
