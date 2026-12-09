# Solana Token Radar

A Solana market analytics dashboard powered by CoinGecko Onchain API.

## Features

- Explore Solana on-chain pools and market metrics.
- Connect a Solana wallet with Phantom or Solflare.
- Save a personal watchlist in this browser.
- Fetch market data through a server-side Next.js API route.

## Requirements

- Node.js 20 or later
- CoinGecko API key with access to the Onchain API

## Setup

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env.local`.
3. Set `COINGECKO_API_KEY` in `.env.local`.
4. Start the development server: `npm run dev`
5. Open `http://localhost:3000`.

## Environment variables

`COINGECKO_API_KEY` is used only on the server in `app/api/pools/route.ts`. Never expose it in client-side code or commit a real key.

## How CoinGecko API is used

The application requests Solana network pool data from the CoinGecko Onchain API through a Next.js route. The route keeps the API key server-side and caches responses briefly to reduce repeated requests. Attribute CoinGecko data in the interface wherever market data is displayed.

## How Solana is used

The app integrates Solana wallet-adapter to let visitors connect Phantom or Solflare wallets. The connected wallet is used to associate a browser-local watchlist with that wallet address. The current starter does not write data to the Solana blockchain; do not describe the watchlist as an on-chain transaction.

## Market filters and risk signals

The dashboard includes adjustable minimum liquidity, minimum 24-hour volume, and maximum absolute 24-hour price-change filters. Results can be sorted by 24-hour volume, liquidity, or largest absolute price movement. A risk-only toggle displays pools with heuristic warning flags.

The current warning thresholds are:
- Liquidity below $10,000: low-liquidity flag.
- 24-hour volume below $10,000: low-volume flag.
- Absolute 24-hour price change of 50% or more: sharp-move flag.
- A higher-severity label is shown for combinations of very low liquidity, low volume, or unusually sharp price moves.

These are informational market-data heuristics only. They are not a token audit, smart-contract audit, honeypot check, or guarantee that an asset is safe or unsafe. Thresholds are starting points and can be changed in the app's filter controls.

## Notes

The dashboard shows the pool data returned by the CoinGecko Onchain API for the Solana network. It is an exploratory analytics tool, not financial advice. Add screenshots and a demo recording after testing the deployed app.
