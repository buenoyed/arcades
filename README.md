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
scripts/         create-lookup-table.ts
```

## 1. Required (`.env`)

| What | Where | Env |
|---|---|---|
| Encryption key for creator wallets | `openssl rand -hex 32` — **back it up offline. Lose it = lose every fee wallet.** | `WALLET_ENCRYPTION_KEY` |
| Session secret | `openssl rand -hex 32` | `SESSION_SECRET` |
| Solana RPC | [helius.dev](https://helius.dev) free plan → copy mainnet RPC + WSS URLs | `SOLANA_RPC_URL`, `NEXT_PUBLIC_SOLANA_RPC_URL`, `NEXT_PUBLIC_SOLANA_WSS_URL` |
| Reown AppKit (wallet connect + email/social login) | [dashboard.reown.com](https://dashboard.reown.com) → new project (AppKit) | `NEXT_PUBLIC_REOWN_PROJECT_ID` |

In the Reown dashboard, add `https://usearcades.fun` to the project's **allowed domains**. Phantom, Solflare, Backpack, WalletConnect wallets, email and Google/X/Discord/GitHub/Apple login all work out of the box.

## 2. Sign-in apps devs use to claim (add the ones you want)

The callback URL is always `https://usearcades.fun/api/auth/{provider}/callback`.

| Platform | Create the app at | Callback / notes | Env |
|---|---|---|---|
| Steam | Nothing to set up | Publishers paste their Steamworks publisher Web API key on `/claim/steam`. We check it with Steam's partner API and never store it. | — |
| itch.io | itch.io → Settings → API keys → **OAuth applications** | Redirect: `{APP_URL}/auth/itch` (not `/api/...`). Scope `profile:me`. | `ITCH_CLIENT_ID` |
| Roblox | create.roblox.com → Dashboard → **Credentials → OAuth 2.0 Apps** | `/api/auth/roblox/callback`, scopes `openid profile`. Unreviewed apps are capped at a few users, so submit for review before launch. | `ROBLOX_CLIENT_ID/SECRET` |
| GitHub | github.com/settings/developers → **New OAuth App** | `/api/auth/github/callback` | `GITHUB_CLIENT_ID/SECRET` (+ optional `GITHUB_TOKEN` for higher lookup limits) |
| X | developer.x.com → your app → **User authentication settings**: OAuth 2.0, Web App (confidential) | `/api/auth/twitter/callback` | `TWITTER_CLIENT_ID/SECRET` (+ optional `TWITTER_BEARER_TOKEN`; without it, lookups use fxtwitter) |
| Twitch | dev.twitch.tv/console → **Register application** (Confidential) | `/api/auth/twitch/callback`. The same keys power channel search. | `TWITCH_CLIENT_ID/SECRET` |
| YouTube | console.cloud.google.com → enable **YouTube Data API v3** → OAuth consent screen → OAuth client (Web) + an API key | `/api/auth/youtube/callback`. Scope `youtube.readonly` is "sensitive", so Google verification is needed past 100 users. | `GOOGLE_CLIENT_ID/SECRET`, `YOUTUBE_API_KEY` |

If a platform isn't configured, its button shows "isn't configured yet" and nothing breaks.

## 3. Recommended

- **One-transaction dev buys.** Without this, a launch with a dev buy needs two wallet approvals.
  ```bash
  npx tsx scripts/create-lookup-table.ts --dry                     # preview
  ALT_AUTHORITY_SECRET=<base58 key of a wallet with ~0.02 SOL> npx tsx scripts/create-lookup-table.ts
  ```
  Then set `LAUNCH_LOOKUP_TABLE=<printed address>`.
- **IPFS fallback.** Coin metadata goes to pump.fun's IPFS first. Add `PINATA_JWT` from pinata.cloud as a backup.
- **Launch fee (optional).** Set `LAUNCH_FEE_LAMPORTS` and `TREASURY_ADDRESS` to charge per launch. The default is free.

## 4. Deploying

- The app stores data in `data/arcades.json` and encrypted keys in `data/wallets/`. Host it somewhere with a **persistent disk**: Railway volume, Fly volume, Render disk or a VPS. Vercel serverless won't work because its filesystem is wiped.
- Set `NEXT_PUBLIC_APP_URL` to your real domain, update every OAuth callback, and add the domain to Reown's allowed domains.
- Back up `WALLET_ENCRYPTION_KEY` and `data/` together. Each one is useless without the other.
- Run a single instance. The store is a single file.

## How it works

1. **Launch:** the server looks up the target (for example `steam:413150`) through official APIs and creates its fee wallet once. It uploads the metadata and builds pump.fun `create_v2` with `creator = fee wallet`. The launcher's wallet signs and pays.
2. **Fees:** pump.fun pays creator fees into the fee wallet's vaults, on both the bonding curve and PumpSwap.
3. **Claim:** the dev signs in through the official platform login. The server builds one transaction that collects from both vaults and pays the dev's wallet, then co-signs it with the fee wallet. The dev's wallet signs and pays the network fee.
4. **Escape hatches:** send the balance to any address, or export the fee wallet's private key.
