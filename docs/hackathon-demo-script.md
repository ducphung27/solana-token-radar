# Solana Token Radar — 3-minute hackathon demo

**Target length:** 2:40–2:55  
**Language:** English voiceover or clear English captions  
**Recording:** use the live app and real API responses; do not edit in simulated numbers.

## Recording outline

| Time | Screen / action | Suggested narration |
|---|---|---|
| 0:00–0:15 | Open the live app on the Market workspace. Show the title and current Trending Pools list. | “Solana Token Radar is a CoinGecko-powered dashboard for exploring Solana DEX pools and understanding the market context behind them.” |
| 0:15–0:40 | Demonstrate the Trending Pools time-window selector, search, sorting or filters. | “The Market workspace uses CoinGecko Onchain data to discover and compare trending Solana liquidity pools. I can search pools and tokens, change the time window, and narrow the current result page by market metrics.” |
| 0:40–1:15 | Switch to New Pools. Point out pool age, DEX, liquidity, volume and 24h move. Open a pool detail. | “The first feature built during the hackathon is New Pools discovery. It uses CoinGecko’s Solana new-pools endpoint to surface newly created pools from its 48-hour feed, with pagination and liquidity and volume filters. Newness is not a safety signal; the risk labels are informational market-data heuristics.” |
| 1:15–1:55 | In the pool detail, press Track lifecycle. Return to New Pools and show the tracked-pools area. If available, show a pool with at least two real observations and the history chart. | “The second hackathon feature is Pool Lifecycle Tracker. I can track up to ten pools and collect timestamped observations of liquidity, reported rolling 24-hour volume and token price. The history is persisted privately and visualized over time. Collection runs every fifteen minutes while this workspace stays open in the browser; it is not a background service.” |
| 1:55–2:25 | Open Portfolio. Connect a wallet only if comfortable and use a wallet you control. Otherwise show the disconnected state and explain the flow. | “The Portfolio workspace connects to Phantom or Solflare for read-only wallet lookups. It uses the public Solana address to retrieve indexed SOL and SPL holdings and show available USD valuations and concentration metrics. The app never asks for a seed phrase or private key and does not sign or submit transactions.” |
| 2:25–2:45 | Show footer attribution and close on the live app URL. | “CoinGecko Onchain data drives the discovery and market views, while Solana wallet connectivity provides the portfolio context. This is a research interface, not investment advice or a security audit.” |

## Before recording

- Make sure the production app is loaded and the API-backed sections return real data.
- For the lifecycle chart, track a pool and wait until at least two real snapshots exist. Do not imply that a chart has historical observations before tracking began.
- Avoid showing wallet addresses unless you explicitly want them public. Never show seed phrases, private keys, API keys, or environment variables.
- Keep the credit **“Data provided by CoinGecko”** and its hyperlink visible in the recording.
- Show the New Pools feature and the lifecycle history clearly; these are the features built during the hackathon.
- Keep the final video under three minutes and set the YouTube/Loom/X link to public or viewable by anyone with the link.

## Suggested README screenshots (capture from the live app)

Save four genuine screenshots in `docs/screenshots/` and replace these instructions with Markdown image embeds:
1. `01-trending-pools.png` — Market → Trending Pools with pool rows and filters visible.
2. `02-new-pools.png` — Market → New Pools with pool age, liquidity, volume and filters visible.
3. `03-pool-lifecycle.png` — A tracked pool with at least two actual observations and its history chart.
4. `04-portfolio.png` — Portfolio workspace with the wallet address obscured, or the read-only connection flow if you prefer not to show holdings.

Use screenshots captured from the real deployed app. Do not fabricate pool rows, history points, balances or metrics.
