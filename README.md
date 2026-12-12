# Solana Token Radar

A wallet-aware Solana market intelligence dashboard powered by CoinGecko Onchain API.

## Product overview

Solana Token Radar has two separate workspaces:

- **Market:** discover loaded Solana DEX pools, search tokens and pools, compare liquidity / volume / price movement, inspect pool details and OHLCV history, and review data-derived market insights.
- **Portfolio:** connect Phantom or Solflare, inspect read-only SOL and SPL token balances, review asset concentration and market-data coverage, and open token details with price history and related Solana pools.

The goal is to connect a user's public Solana wallet holdings with the market context behind those assets.

## Features

- CoinGecko Onchain Solana trending-pool discovery, search and pool detail views.
- New Pools discovery for pools created in the last 48 hours, with server-side pagination, pool age, liquidity / 24h volume filters and market-data risk heuristics.
- Pool Lifecycle Tracker for up to 10 user-selected pools, with private 15-minute market snapshots and historical liquidity / reported volume / base-token price charts.
- Market insights for highest loaded-pool volume, volume-to-liquidity comparison, largest reported 24h move, and a low-liquidity / higher-volume watch condition.
- Liquidity, volume and price-movement filters.
- OHLCV charts for pool and token detail views where data is available.
- Read-only Phantom and Solflare wallet connection.
- Portfolio allocation, top-three concentration and market-data coverage metrics.
- Clickable wallet holdings with token details and related top pools.
- Browser-local watchlist associated with the connected wallet address.

## Built during the Long Tail hackathon (1–15 Dec 2026)

Solana Token Radar started as a wallet-aware Solana market dashboard. The following two clearly separate product features were implemented during the hackathon window, beginning 1 Dec 2026:

### 1. New Pools discovery

- Added a dedicated New Pools view powered by CoinGecko's Solana `new_pools` endpoint.
- Shows newly created pools from the endpoint's 48-hour discovery window, with pool age, DEX and token metadata, reported price, 24h price change, volume and reserve liquidity.
- Added server-side pagination and user filters for minimum liquidity and minimum reported 24h volume.
- Lets users open a pool's detail view and inspect available OHLCV history.
- The view makes clear that a newly created pool is not necessarily a good-quality or safe pool; risk indicators are informational market-data heuristics only.

### 2. Pool Lifecycle Tracker

- Added a user-selected tracker for up to 10 pools, launched from a pool detail view.
- Records a first observation when tracking starts, then checks tracked pools every 15 minutes while the visitor keeps the Market → New Pools workspace open.
- Persists timestamped observations in a private Vercel Blob store through a server-side API route. API credentials and the Blob write token remain server-side.
- Charts observed liquidity, reported rolling 24h volume and base-token USD price over time.
- History starts only after tracking begins. Collection pauses when the tab is closed or the visitor leaves the New Pools workspace; it is not a background monitoring service.

These are the hackathon-period additions. The Trending Pools workspace, wallet portfolio, and their supporting views form the earlier product baseline.

## Requirements and setup

- Node.js 20 or later.
- CoinGecko API key with access to the required Onchain endpoints.

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env.local`.
3. Set `COINGECKO_API_KEY` in `.env.local`.
4. Start the development server: `npm run dev`
5. Open `http://localhost:3000`.

## Environment variables and key security

`COINGECKO_API_KEY` is read only by server-side Next.js API routes, including pool discovery, pool search, pool details / OHLCV, token details / OHLCV, and wallet balances / token metadata. Never expose the real key in client-side code, public screenshots, browser console output, or Git commits. The repository contains only a placeholder in `.env.example`.

## How CoinGecko API is used

CoinGecko Onchain API is the core source of market and wallet data:

- Solana pool discovery and searchable pool results.
- Token metadata and token profile information.
- Pool and token OHLCV history for price charts.
- Solana wallet token balances and USD valuation.
- Token / pool liquidity, 24h volume and reported price movement where returned by the API.

The server-side routes keep the API key out of the browser. Responses are shown with explicit unavailable / incomplete states when CoinGecko does not return enough information. Market Insights are calculated only from the pool records currently loaded by the app, not from every Solana pool.

Attribute CoinGecko wherever its data is displayed in the interface and demo. The public app displays the required credit, **“Data provided by CoinGecko”**, linked to [https://www.coingecko.com/en/api](https://www.coingecko.com/en/api).

## How Solana is used

The app integrates Phantom and Solflare through Solana wallet-adapter. A connected wallet's public address is used for a read-only CoinGecko Onchain Wallet API lookup on the Solana network. The Portfolio tab displays native SOL and SPL token holdings, balances, available USD values, market-data coverage, and concentration across the largest priced assets.

The app does not request seed phrases or private keys. It does not request wallet signatures or transaction approvals, and it does not submit transactions or write to the Solana blockchain. The watchlist is stored locally in the browser and is not an on-chain feature.

## Portfolio intelligence methodology

- **Portfolio allocation:** each displayed asset's reported USD value divided by CoinGecko's reported total wallet value when available.
- **Top-three concentration:** combined value of the three largest priced holdings on page 1 divided by the reported total wallet value. CoinGecko wallet results are requested in descending USD value order.
- **Market-data coverage:** share of holdings on the currently loaded page with both a usable USD price and USD position value.
- **Unpriced / incomplete:** holdings on the currently loaded page missing a usable USD price or position value.

Wallet balances are paginated at up to 100 holdings per page. Coverage and incomplete-data counts are scoped to the current page. Top-three concentration and largest allocations are shown on page 1, where the highest-value holdings are returned first. Metrics may be incomplete for unindexed assets.

## Trending pools and pagination

The Market tab uses CoinGecko's Trending Pools by Network endpoint:
`/onchain/networks/solana/trending_pools`.

The default trend window is 24 hours. Users can switch to 5 minutes, 1 hour, 6 hours, or 24 hours. The endpoint returns liquidity pools ranked as trending by CoinGecko for the selected duration. It does not return a deduplicated token ranking: the same token may appear in multiple pools, and each row represents a base/quote liquidity pool.

Each API page returns up to 20 pools. The numbered page controls request the chosen page directly from CoinGecko, rather than splitting the first page in the browser. CoinGecko documents pagination beyond page 10 for Analyst plans and above. The endpoint does not expose a fixed total-page count, so the UI uses previous/next navigation and a rolling page-number window. Search results continue to use the separate Search Pools endpoint.

## New Pools discovery

The New Pools view uses CoinGecko's network-specific endpoint:
`/onchain/networks/solana/new_pools`.

CoinGecko documents this feed as returning newly created pools from the past 48 hours, with up to 20 pools per page. The app requests base-token, quote-token and DEX metadata, then shows pool age, reported USD price, 24h price change, 24h volume, liquidity and the existing informational market-risk heuristic. Users can narrow the current API page by minimum liquidity and minimum 24h volume. These client-side thresholds apply only to the currently loaded page; they do not scan all new pools or all Solana markets. The API page controls request subsequent pages directly from CoinGecko.

Newness is a discovery attribute, not a quality or safety signal. The displayed risk labels are market-data heuristics and are not smart-contract audits or honeypot checks.

## Pool Lifecycle Tracker

The Pool Lifecycle Tracker lets a visitor track up to 10 Solana pools from the pool detail view. When tracking starts, the app records an initial observation from the CoinGecko Onchain pool-detail endpoint. While the Market → New Pools workspace remains open in the browser, tracked pools are checked every 15 minutes.

Snapshots are written to a private Vercel Blob store through the server-side `/api/pool-history` route. The browser never receives the Blob read-write token or the CoinGecko API key. The API stores at most one snapshot per pool in each 15-minute time bucket and avoids repeat CoinGecko calls when that bucket has already been recorded.

Each snapshot stores the observation timestamp, reported USD liquidity, reported rolling 24h volume, base-token USD price, reported 24h price change, pool creation time and DEX name when available. The detail view charts historical liquidity, reported 24h volume or base-token price. The history API returns up to the latest 192 observations.

History begins only after a pool is tracked. The app does not fabricate or reconstruct earlier liquidity history. Collection is browser-session driven, not a background service: it pauses when the visitor closes the tab or leaves the New Pools workspace. The watchlist of tracked pool addresses is local to that browser. Stored snapshots remain in the private Blob store.

The reported 24h volume is a rolling API metric, not interval trading flow. Historical market metrics are descriptive observations, not price forecasts, investment recommendations, contract audits or safety guarantees.

For local development, configure both `COINGECKO_API_KEY` and `BLOB_READ_WRITE_TOKEN`. Create a private Vercel Blob store and use its read-write token. If Blob storage is not configured, the tracker API returns a storage-configuration error instead of silently using ephemeral memory.

## Market insights methodology

- Highest 24h volume: the largest reported 24h volume among the currently loaded trending pools.
- Volume / liquidity: 24h volume divided by reported pool liquidity, for pools with at least $10,000 liquidity. This is a descriptive comparison, not slippage, net capital flow, or an execution estimate.
- Largest 24h move: largest absolute reported 24h price change among currently loaded trending pools.
- Liquidity watch: identifies a loaded pool with reported liquidity below $10,000 and 24h volume of at least $10,000.

Market Insights and headline totals describe only the currently loaded trending-pool page and selected duration, not the complete Solana market.

## Risk signals and limitations

Risk labels are informational heuristics based on available CoinGecko market data. For pools, the current thresholds include liquidity below $10,000, 24h volume below $10,000, and absolute 24h price movement of 50% or more. Higher severity is assigned for selected combinations of very low liquidity, low volume, or sharp price moves. If required data is missing and no observed warning condition can be established, the status is **Unknown**, not No Flag.

For wallet holdings, signals use reported token liquidity and 24h price movement. These labels are not a smart-contract audit, honeypot check, exploit detector, or guarantee that an asset is safe or unsafe. Thresholds are heuristic and can change as market data changes.

## Data attribution and demo checklist

- Display the prominent credit **“Data provided by CoinGecko”** with a hyperlink to [https://www.coingecko.com/en/api](https://www.coingecko.com/en/api) wherever CoinGecko data is shown publicly.
- Include 2–4 screenshots or GIFs of the working app in the final submission materials.
- Record a public demo video of no more than 3 minutes.
- Never include a real API key in the repository, screenshots, or video.

### Working app screenshots

**Trending Solana Pools overview**

![Solana Token Radar Trending Pools overview](docs/screenshots/01-trending-pools-overview.webp)

**Trending Solana Pools with market metrics**

![Solana Token Radar pool market metrics](docs/screenshots/02-trending-pools-metrics.webp)

Additional screenshots of the New Pools discovery view and Pool Lifecycle Tracker chart should be added after capturing those states from the live application. The lifecycle chart screenshot should show at least two real observations.

