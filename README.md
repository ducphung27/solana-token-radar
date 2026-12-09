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

## Notes

This is an MVP starter. Verify API access and response shape with your CoinGecko Analyst key before presenting the app as fully operational. Add screenshots and a demo recording after testing the deployed app.
