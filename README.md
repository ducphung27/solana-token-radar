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

The app integrates Solana wallet-adapter so visitors can connect Phantom or Solflare. The connected public wallet address is used for a read-only CoinGecko Onchain Wallet API lookup on the Solana network. The portfolio view displays token balances, token names and symbols, estimated USD values, price movement, and token liquidity where available.

The user does not need to sign a message or approve a transaction to view holdings. The app never requests seed phrases or private keys. The watchlist remains browser-local and is associated with the connected wallet address; the current app does not write data or transactions to the Solana blockchain.

## Wallet portfolio risk signals

Risk labels are informational heuristics based on CoinGecko's per-token total liquidity and 24-hour price change:
- High signal: liquidity below $2,500, or liquidity below $10,000 combined with a 24-hour price move of at least 50%.
- Caution: liquidity below $10,000, or a 24-hour price move of at least 50%.
- Unknown: one or more required market metrics are unavailable.
- No flag: available metrics do not cross the thresholds above.

These labels are not a smart-contract audit, honeypot check, or guarantee that a token is safe or unsafe. The API response is paginated at 100 holdings per page.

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

## Token logos

The wallet portfolio and pool tables show token logos from CoinGecko Onchain token metadata when available. Pool rows display base and quote token logos. If a token has no indexed image or its image cannot load, the interface uses a symbol/name fallback avatar.


## Pool discovery and detail view

The Trending Solana Pools search field uses CoinGecko's Onchain Search Pools endpoint and searches Solana pools by token name, token symbol, token contract/mint address, or pool address. Results include the base and quote token metadata and available token images.

Click any pool row to open its detail view. The detail view retrieves the pool's current metrics and OHLCV history from CoinGecko Onchain API. It offers 24-hour, 7-day, and 30-day price chart ranges, plus pool address, DEX, pool creation date, fee, 24-hour buys/sells, and buy/sell volume where returned by CoinGecko.

The chart is based on CoinGecko OHLCV records in USD. Pools with insufficient trading history may not have enough candles to render a chart; the UI displays an explanatory message instead of fabricating data.


## Wallet token detail view

Each asset row in My Solana Portfolio is clickable. The token detail view uses CoinGecko Onchain API to retrieve token profile data by Solana mint address, top trading pools, and token OHLCV price history where available. Native SOL uses the canonical wrapped-SOL mint for token market data while the wallet holding itself remains identified as native SOL.

The detail view includes wallet balance and position value, token USD price, 24-hour volume and price change, total liquidity, market cap and FDV when returned, a 24H / 7D / 30D OHLCV chart, and the top Solana trading pools. The top pool rows can be opened to the existing pool detail view. Unindexed tokens may have partial profile data or no token chart; in those cases, the view uses the available wallet balance data and shows a clear unavailable-data message.
