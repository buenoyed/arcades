# ARCADES

The game launchpad on pump.fun: a boot screen and 3D PSP intro, then launch coins for any game or dev. Creator fees go to a wallet only the real dev can claim.

```bash
npm install
npm run dev                     # local dev (set NEXT_PUBLIC_APP_URL=http://localhost:3000 while doing so)
npm run build && npm start      # production
```

All config lives in **`.env`**. The encryption key and session secret are already generated; fill in the rest as described below.

```
public/assets/   PSP model, intro clips, music, fonts, logo
src/app/         pages + API routes
src/components/  UI (intro/ = boot + 3D PSP scene, arcade.tsx = music that persists across pages)
src/lib/         pump.fun launch/claim, identities, OAuth, wallet vault, store
scripts/         load-env.ts (for one-off tsx scripts)
```

## 1. Required (`.env`)

| What | Where | Env |
|---|---|---|
| Encryption key for creator wallets | `openssl rand -hex 32` — **back it up offline. Lose it = lose every fee wallet.** | `WALLET_ENCRYPTION_KEY` |
| Session secret | `openssl rand -hex 32` | `SESSION_SECRET` |
| Solana RPC (server-only) | [helius.dev](https://helius.dev) free plan → mainnet RPC URL | `SOLANA_RPC_URL` |
| Reown AppKit (wallet connect + email/social login) | [dashboard.reown.com](https://dashboard.reown.com) → new project (AppKit) | `NEXT_PUBLIC_REOWN_PROJECT_ID` |

In the Reown dashboard, add `https://usearcades.fun` to the project's **allowed domains**. Phantom, Solflare, Backpack, WalletConnect wallets, email and Google/X/Discord/GitHub/Apple login all work out of the box.

## 2. Sign-in apps devs use to claim (add the ones you want)

The callback URL is always `https://usearcades.fun/api/auth/{provider}/callback`.

| Platform | Create the app at | Callback / notes | Env |
|---|---|---|---|
| Steam | Nothing to set up | Publishers paste their Steamworks publisher Web API key on `/claim/steam`. We check it with Steam's partner API and never store it. | — |
| itch.io | itch.io → Settings → API keys → **OAuth applications** | Redirect: `{APP_URL}/auth/itch` (not `/api/...`). Scope `profile:me`. | `ITCH_CLIENT_ID` |
| Roblox | create.roblox.com → Dashboard → **Credentials → OAuth 2.0 Apps** | `/api/auth/roblox/callback`, scopes `openid profile`. Unreviewed apps are capped at a few users, so submit for review before launch. | `ROBLOX_CLIENT_ID/SECRET` |
| Fortnite (Epic Games) | dev.epicgames.com/portal → your product → **Epic Account Services**: create an application, set Permissions to *Basic Profile*, link a client (policy *GameClient* or *Peer2Peer* is fine) | Redirect URL `/api/auth/fortnite/callback`. Until Epic's brand review approves the application, only members of your Epic organization can sign in. | `EPIC_CLIENT_ID/SECRET` |
| GitHub | github.com/settings/developers → **New OAuth App** | `/api/auth/github/callback` | `GITHUB_CLIENT_ID/SECRET` (+ optional `GITHUB_TOKEN` for higher lookup limits) |
| X | developer.x.com → your app → **User authentication settings**: OAuth 2.0, Web App (confidential) | `/api/auth/twitter/callback` | `TWITTER_CLIENT_ID/SECRET` |
| Twitch | dev.twitch.tv/console → **Register application** (Confidential) | `/api/auth/twitch/callback`. The same keys power channel search. | `TWITCH_CLIENT_ID/SECRET` |
| YouTube | console.cloud.google.com → enable **YouTube Data API v3** → OAuth consent screen → OAuth client (Web) + an API key | `/api/auth/youtube/callback`. Scope `youtube.readonly` is "sensitive", so Google verification is needed past 100 users. | `GOOGLE_CLIENT_ID/SECRET`, `YOUTUBE_API_KEY` |

If a platform isn't configured, its button shows "isn't configured yet" and nothing breaks.

## 3. Recommended

- **Launch lookup table (automatic).** The launch and its locked fee split only fit in one transaction with an address lookup table owned by the platform wallet (vault key `platform:rewards`). The very first launch creates it: the launcher approves a one-time setup transaction of about 0.004 SOL.
- **Launch fee.** Every launch sends 0.01 SOL (`CREATOR_LAUNCH_FEE_SOL` in `src/lib/env.ts`) to the creator's fee wallet, claimable with their trading fees.
- **Holder rewards (Steam, Roblox and Fortnite coins only).** Gift cards come from Cryptorefills, paid in SOL. Set `CRYPTOREFILLS_EMAIL` to an inbox only you can read: Cryptorefills emails a copy of every code there. Optionally set `CRYPTOREFILLS_PARTNER_ID` from your Cryptorefills account page. Without the email, the holder half of fees still collects per coin and nothing is bought. Run `npx tsx scripts/check-cryptorefills.ts` to check every $20 card; it never creates an order. Set `REWARDS_WORKER=off` to pause the worker.
  Coins for a Steam game, Steam account, Roblox creator or Fortnite creator get the locked 50/50 split; the platform → card map is in `src/lib/cards.ts`. Coins for every other platform launch without a split and pay their creator 100%. Older coins for other platforms that already have a locked split forward their holder half to the creator's fee wallet every round.
  Fortnite creators are found by creator code, fortnite.com/@name or island code (Epic's public Fortnite Ecosystem API for islands, fortnite-api.com for creator code → Epic account ID). Coins are keyed to the Epic account ID, which is what Epic sign-in returns.
  Each split coin has its own gift card wallet (vault key `rewards:<mint>`, shown on the coin page). It receives that coin's holder 50%, pays its own network fees and pays Cryptorefills. To move coins launched before the split existed, send the platform wallet about 0.009 SOL per coin.
  Older coins can only move after the fact, so a few minutes of their fees still go 100% to the dev.

## 4. Deploying

- The app stores data in `data/arcades.json` and encrypted keys in `data/wallets/`. Host it somewhere with a **persistent disk**: Railway volume, Fly volume, Render disk or a VPS. Vercel serverless won't work because its filesystem is wiped.
- Set `NEXT_PUBLIC_APP_URL` to your real domain, update every OAuth callback, and add the domain to Reown's allowed domains.
- Back up `WALLET_ENCRYPTION_KEY` and `data/` together. Each one is useless without the other.
- Run a single instance. The store is a single file.

## How it works

1. **Launch:** the server looks up the target (for example `steam:413150`) through official APIs and creates its fee wallet once. It uploads the metadata and builds one transaction:
   - pump.fun `create_v2` with `creator = fee wallet`;
   - the launch fee;
   - Steam, Roblox and Fortnite coins only: `create_fee_sharing_config` and `update_fee_shares` (50% fee wallet, 50% the coin's own gift card wallet), which also locks the config.

   For split coins the fee wallet co-signs it on the server, then the launcher's wallet signs and pays, so the coin never trades without the split. A dev buy goes in the same transaction when it fits, otherwise right after.
2. **Rewards worker** (every 10 min, `src/lib/rewards.ts`):
   - Pays out each split into the coin's gift card wallet (or, for older coins on other platforms, on to the creator).
   - Each round, every coin that can cover a $20 card (Steam USD, Roblox USD or Fortnite USD) buys one on Cryptorefills and draws one winner among holders of at least 100,000 tokens (one card per coin per round). Cryptorefills checks the order before any SOL is sent. At most 25 cards are in delivery at once, and a failed order pauses buying for an hour.
   - Odds grow with the square root of the tokens held. Only tokens also held at the previous round count, and the coin's last winner sits out.
   - The seed is a finalized blockhash, mint and order id.
   - Winners sign a message on `/rewards` to see the code.
3. **Claim:** the dev signs in through the official platform login (on `/claim`, their profile or the coin page; signed-in accounts show in the header). The server builds one transaction that collects from both vaults and pays the dev's wallet, then co-signs it with the fee wallet. The dev's wallet signs and pays the network fee.
4. **Escape hatches:** send the balance to any address, or export the fee wallet's private key.
