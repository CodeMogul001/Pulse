# Pulse

**A discovery-first Solana terminal for perpetual futures, prediction markets and community markets.**

**Live app:** https://pulse-five-indol-76.vercel.app

> ## Read this before connecting a wallet
>
> Pulse is a **prototype**. Market data is fetched from live services, but trading is mostly simulated.
>
> - Perp and prediction positions are **paper trades** stored in your browser. No order is placed.
> - Deposit, withdraw, transfer and convert only change **displayed balances**. No funds move.
> - Entering a community market with a **real wallet connected** asks you to sign a **Solana mainnet transaction that moves real SOL** for a fee. Use the demo wallet instead. See [Community markets](#community-markets).
> - Community markets, volumes, participant counts and conviction records include **made-up sample data**.
> - The Solana program is **not deployed** and is not ready to be.

## Contents

- [What Pulse does](#what-pulse-does)
- [What is real and what is simulated](#what-is-real-and-what-is-simulated)
- [Terminal tour](#terminal-tour)
- [Community markets](#community-markets)
- [Resolution and oracles](#resolution-and-oracles)
- [Proof of Conviction](#proof-of-conviction)
- [Market Translator](#market-translator)
- [Architecture](#architecture)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [API reference](#api-reference)
- [Solana program](#solana-program)
- [Deployment](#deployment)
- [Data storage and privacy](#data-storage-and-privacy)
- [Known limitations](#known-limitations)
- [Roadmap suggestions](#roadmap-suggestions)

## What Pulse does

Traders often jump between several apps to watch perps, prediction markets and community bets. Pulse puts them on one screen:

- **Phoenix perpetuals** with live prices, order books, funding and open interest
- **Jupiter prediction markets** with live Yes/No pricing
- **Community markets** that users create, including football, tweet and price markets
- **A live PnL card** for each open position
- **Plain-English explanations** of any market, written by Gemini
- **Proof of Conviction**, a record of how confident you were and whether you were right

## What is real and what is simulated

| Feature | Data | Action |
|---|---|---|
| Perp markets | Live (Phoenix REST and WebSocket) | Paper position |
| Prediction markets | Live (Jupiter Prediction API) | Paper position |
| 24h price change | Live (CoinGecko, with a server fallback) | |
| Wallet connection | Real (Phantom, Solflare) or demo wallet | |
| On-chain balances | Read from Solana mainnet | Read only |
| Trading balances | Start at 2,500 USDC and 12.5 SOL | Simulated |
| Convert | Live Jupiter quote | Simulated swap |
| Deposit, withdraw, transfer | | Simulated |
| Community markets | Stored in your browser | Simulated, except the entry fee with a real wallet |
| Football scores | Live (ESPN scoreboard) | Resolution is manual |
| Tweet check | Live (X oEmbed) | Resolution is manual |
| Market Translator | Gemini | |

## Terminal tour

### Pulse tab
A combined view of perps, trending predictions and your positions.

### Perps tab
- Search, filter by **All Assets**, **Crypto** or **Equities & Macro**
- Sort by open interest, funding or 24h move
- A status indicator for the Phoenix WebSocket feed
- Order ticket with Long/Short, collateral presets, leverage up to the market maximum and an order book preview
- Liquidation price is a **simple estimate** (`0.92 / leverage` from entry), not Phoenix's margin calculation
- Fees and funding are not deducted from paper PnL

### Predictions tab
- Trending markets, with crypto listed first
- Buy Yes or No shares and see shares, maximum payout and return

### Positions and PnL card
Open positions update with live prices. Closing one returns collateral plus PnL to the simulated balance.

### Wallet tab
Connect a wallet or use the **demo wallet**, view balances, and try the convert, deposit, withdraw and transfer screens.

### Themes
Four themes (Dark, Midnight, Soft Navy, Minimal) with preset or custom accent colors.

## Community markets

### Market types

| Type | Description |
|---|---|
| Binary | Yes or No |
| Multi-choice | 2 to 6 outcomes |
| Price sprint | SOL, BTC or ETH above or below a target, from 5 minutes upward |
| Tweet | Whether an account posts a phrase, with optional like and repost targets |
| Football | Match winner, both teams to score, over/under goals, correct score, player to score, tournament winner |

Supported leagues: Premier League, Champions League, La Liga, Bundesliga, Serie A and Ligue 1.

### Pricing
Each outcome has a reserve. Displayed probability is based on the inverse of each reserve, kept between 1% and 99%. Buying an outcome shifts the reserves and raises its probability. Seed liquidity is at least 20 USD. This runs in the browser; it is not an on-chain pool.

### Participation fee
The target fee is about **$0.10 in SOL**, split **80% to the creator** and **20% to the platform**.

**What happens today when a real wallet is connected:**

- The app builds a **mainnet** transaction with the SOL transfers and a memo describing the entry.
- Your stake is **not** transferred. Only the fee is.
- The platform treasury is a **placeholder address** (the System Program), so the 20% transfer is expected to fail, or would be unrecoverable if it succeeded.
- Sample markets use example creator addresses that you do not control.
- If you reject the transaction or it fails, the app **still opens a simulated position**.

### Lifecycle

```
open ──> proposed ──> resolved
             │            ▲
             └─> disputed ┘
```

All of this is local to your browser. Other users do not see your markets.

## Resolution and oracles

The resolution console helps you check evidence. A person still chooses the outcome.

| Source | Used for | Notes |
|---|---|---|
| Pyth Hermes | Price markets | Only when `PYTH_API_KEY` is set |
| Phoenix spot | Price fallback | Labelled "Phoenix / Pyth Spot Reference" |
| Coinbase spot | Last fallback | Labelled "Switchboard / Spot Aggregate", although the price comes from Coinbase |
| X oEmbed | Tweet markets | Checks the post's author and phrase, not likes, reposts or post time |
| ESPN scoreboard | Football | Can suggest a winner for 1X2, both-score, over/under and correct score |

## Proof of Conviction

When entering a community market you can record a confidence level (1–100%) and a reason of up to 280 characters.

Once the market resolves, each record gets a **Brier score**: `(confidence − outcome)²`, where outcome is 1 if you were right and 0 if not. Lower is better. The dashboard shows accuracy, average score and a leaderboard.

Records are stored locally and are not proof to anyone else.

## Market Translator

Gemini explains a market in four parts: implied odds, recent movement, activity and a plain summary. It is instructed not to give financial advice or predict outcomes. AI text can still be wrong.

It needs `GEMINI_API_KEY` and the server. The model name (`gemini-4-hydrogen`) is set in `server.ts`; make sure your key has access to it, or change it.

## Architecture

**Stack:** React 19, TypeScript, Vite, Tailwind CSS 4, Motion, Express, Solana web3.js and wallet adapter, Google Gen AI SDK, Anchor (program source).

```
Browser (React)
  ├── /api/* ──> Express server ──> Phoenix, Jupiter, CoinGecko, Pyth,
  │                                 Coinbase, ESPN, X, Solana RPC, Gemini
  ├── direct fallback ──> Phoenix, Jupiter, CoinGecko, Solana RPC
  ├── WebSocket ──> Phoenix live prices and order books
  ├── Wallet ──> Solana mainnet (community entry fee)
  └── localStorage ──> positions, balances, markets, convictions, theme
```

```
server.ts                    API proxy, oracles, Gemini
src/App.tsx                  Layout, tabs, positions
src/components/              Cards, modals, wallet, community UI
src/hooks/useMarketData.ts   Polling and WebSocket
src/hooks/useCommunityMarkets.ts   Community state and sample data
src/lib/                     API clients, AMM, formatting, themes
src/types/                   Shared types
programs/pulse-markets/      Anchor program source
Anchor.toml                  Anchor configuration
```

**Refresh rates:** perps every 25 seconds, predictions every 30 seconds, plus live WebSocket updates. The server caches perps and predictions for 20 seconds, 24h changes for 45 seconds and football for 60 seconds.

## Quick start

**Requirements:** Node.js 22.18 or later, and npm (a `bun.lock` file is also included).

```bash
git clone https://github.com/CodeMogul001/Pulse.git
cd Pulse
npm install
cp .env.example .env   # optional
npm run dev
```

Open http://localhost:3000.

| Command | Purpose |
|---|---|
| `npm run dev` | Server with Vite |
| `npm run build` | Build the frontend into `dist/` |
| `npm start` | Run the server (set `NODE_ENV=production` to serve `dist/`) |
| `npm run preview` | Preview the static build |
| `npm run lint` | TypeScript check |
| `npm run clean` | Remove build output |

## Configuration

Everything is optional for browsing markets. These are read by the server.

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | none | Market Translator |
| `JUPITER_API_KEY` | none | Sent with prediction requests |
| `PYTH_API_KEY` | none | Pyth Hermes prices |
| `SOLANA_RPC_URL` | Public mainnet RPC | Balance lookups on the server |
| `PHOENIX_REST_BASE` | `https://perp-api.phoenix.trade` | Phoenix API |
| `JUPITER_PREDICTION_BASE` | `https://api.jup.ag/prediction/v1` | Prediction API |
| `JUPITER_SWAP_BASE` | `https://lite-api.jup.ag/swap/v1` | Quotes and swaps |
| `PORT` | `3000` | Server port |
| `NODE_ENV` | unset | `production` serves the build |

The browser code uses its own fixed endpoints and the public mainnet RPC, so these overrides do not affect it. Never put keys in frontend code.

## API reference

| Method and path | Purpose |
|---|---|
| `GET /api/perps` | Active Phoenix markets |
| `GET /api/perps/:symbol` | One market's detail |
| `GET /api/predictions` | Open Jupiter prediction markets |
| `GET /api/jupiter/quote` | Swap quote (`inputMint`, `outputMint`, `amount`, `slippageBps`) |
| `POST /api/jupiter/swap` | Build a swap transaction (not used by the interface) |
| `GET /api/solana/balances/:pubkey` | SOL and USDC balances |
| `GET /api/oracles/price/:asset` | Price for `SOL`, `BTC` or `ETH` |
| `POST /api/oracles/tweet-verify` | Check a post (`tweetUrl`, `handle`, `targetPhrase`) |
| `GET /api/oracles/football?league=` | Fixtures and scores |
| `POST /api/translator` | Gemini market explanation |

`league` accepts `eng.1`, `uefa.champions`, `esp.1`, `ger.1`, `ita.1`, `fra.1` or `all`. `all` returns only the first three.

## Solana program

Source: [`programs/pulse-markets/src/lib.rs`](programs/pulse-markets/src/lib.rs), written with Anchor 0.30.1.

| Instruction | Purpose |
|---|---|
| `initialize_platform` | Set the treasury |
| `initialize_market` | Create a market with 2–6 outcomes |
| `enter_market` | Pay the fee and stake into a vault |
| `record_conviction` | Store confidence and reasoning |
| `propose_resolution` | Creator proposes a winner after the end time |
| `dispute_resolution` | Challenge during the window |
| `finalize_resolution` | Set the winning outcome |

**Status: draft. Do not deploy it with real funds.**

- The program ID is a placeholder, and the web app does not call the program.
- There is **no claim or payout instruction**, so staked SOL could not be withdrawn.
- `finalize_resolution` does not restrict who can resolve a market.
- The fee amount is supplied by the caller and is not checked on-chain.
- `Cargo.toml` does not enable `init-if-needed`, which the code uses, so expect a build error.
- It has no tests and no audit.

## Deployment

| Mode | What works |
|---|---|
| Full server (`npm run build`, then `NODE_ENV=production npm start`) | Everything described above |
| Static hosting of `dist/` | Market data through direct fallbacks and simulated trading. Translator, football scores and tweet checks need the server. |

The server has no authentication or rate limiting. Add both before exposing it publicly, because anyone could use your Gemini and API quotas.

## Data storage and privacy

- Positions, balances, community markets, convictions and theme are kept in `localStorage`. Clearing site data erases them.
- There is no database or user account.
- Wallet addresses and market queries are sent to the third-party services listed above.
- Memo text in a signed transaction, including your conviction note, is **public and permanent** on-chain.

## Known limitations

- Trading is simulated; nothing is routed to Phoenix or Jupiter
- Community markets are not shared between users
- Resolution is manual and can be done by anyone using that browser
- Sample markets and statistics are not real activity
- The server lists up to 16 perp markets; the static fallback lists 12
- No automated tests
- Third-party APIs can change, rate-limit or go offline

Nothing in Pulse is financial advice. Betting and leveraged trading carry risk and may be restricted where you live.

## Roadmap suggestions

- [ ] Use devnet until the program is finished
- [ ] Add claim and payout logic, access control and fee checks
- [ ] Set a real program ID and treasury, then test and audit
- [ ] Make the app call the program, and stop treating failed transactions as entries
- [ ] Store community markets on a shared backend or on-chain
- [ ] Route real orders to Phoenix and Jupiter
- [ ] Add tests, authentication and rate limiting
