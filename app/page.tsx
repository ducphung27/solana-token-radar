"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";

type Pool = {
  id: string;
  attributes: {
    name?: string;
    address?: string;
    base_token_price_usd?: string;
    volume_usd?: { h24?: string };
    reserve_in_usd?: string;
    price_change_percentage?: { h24?: string };
  };
};

type ApiPayload = { data?: Pool[]; error?: string; detail?: string };

const money = (value?: string | number | null) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(4)}`;
};

const price = (value?: string) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return n < 0.01 ? `$${n.toPrecision(4)}` : `$${n.toLocaleString("en-US", { maximumFractionDigits: 4 })}`;
};

export default function Home() {
  const { publicKey, connected } = useWallet();
  const [pools, setPools] = useState<Pool[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const walletId = publicKey?.toBase58() ?? "";

  useEffect(() => {
    if (!walletId) {
      setWatchlist([]);
      return;
    }
    try {
      const saved = localStorage.getItem(`str-watchlist-${walletId}`);
      setWatchlist(saved ? JSON.parse(saved) : []);
    } catch {
      setWatchlist([]);
    }
  }, [walletId]);

  const loadPools = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/pools", { cache: "no-store" });
      const payload: ApiPayload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to load market data");
      setPools(payload.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadPools(); }, [loadPools]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pools.filter((pool) => !q || (pool.attributes.name ?? "").toLowerCase().includes(q));
  }, [pools, query]);

  const toggleWatch = (poolId: string) => {
    if (!walletId) return;
    const next = watchlist.includes(poolId)
      ? watchlist.filter((id) => id !== poolId)
      : [...watchlist, poolId];
    setWatchlist(next);
    localStorage.setItem(`str-watchlist-${walletId}`, JSON.stringify(next));
  };

  const watched = pools.filter((pool) => watchlist.includes(pool.id));
  const totalVolume = pools.reduce((sum, pool) => sum + Number(pool.attributes.volume_usd?.h24 ?? 0), 0);
  const totalLiquidity = pools.reduce((sum, pool) => sum + Number(pool.attributes.reserve_in_usd ?? 0), 0);

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-mark">◈</span> SOLANA <b>TOKEN RADAR</b></a>
        <div className="top-actions">
          <span className="network-pill"><i /> SOLANA MAINNET</span>
          <WalletMultiButton />
        </div>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">ONCHAIN MARKET INTELLIGENCE</div>
          <h1>See the pulse of<br /><span>Solana markets.</span></h1>
          <p className="hero-copy">Explore decentralized exchange pools, compare market activity, and keep your favorite markets close.</p>
          <div className="hero-note">Market data powered by <b>CoinGecko API</b></div>
        </div>
        <div className="hero-orb"><div className="orb-core">◎</div><span className="orb-label">SOLANA<br />ECOSYSTEM</span></div>
      </section>

      <section className="stats-grid">
        <article className="stat-card"><span>POOLS LOADED</span><strong>{loading ? "…" : pools.length}</strong><small>Solana DEX markets</small></article>
        <article className="stat-card"><span>24H VOLUME</span><strong>{loading ? "…" : money(totalVolume)}</strong><small>Across loaded pools</small></article>
        <article className="stat-card"><span>POOL LIQUIDITY</span><strong>{loading ? "…" : money(totalLiquidity)}</strong><small>Combined reserve value</small></article>
        <article className="stat-card"><span>MY WATCHLIST</span><strong>{connected ? watchlist.length : "—"}</strong><small>{connected ? "Saved for this wallet" : "Connect wallet to save"}</small></article>
      </section>

      <section className="content-card">
        <div className="section-heading">
          <div><div className="eyebrow">DISCOVER</div><h2>Trending Solana pools</h2><p>Top pools returned by CoinGecko Onchain API.</p></div>
          <button className="refresh" onClick={() => void loadPools()} disabled={loading}>{loading ? "Loading…" : "↻ Refresh data"}</button>
        </div>
        <div className="toolbar">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search token or pool name…" />
          <span className="result-count">{filtered.length} markets</span>
        </div>
        {error && <div className="error-box"><b>Market data unavailable</b><span>{error}</span><small>Check your API key and plan access, then refresh.</small></div>}
        {loading && <div className="empty">Connecting to CoinGecko…</div>}
        {!loading && !error && filtered.length === 0 && <div className="empty">No pools returned for this search.</div>}
        {!loading && !error && filtered.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>POOL / DEX</th><th>PRICE (USD)</th><th>24H CHANGE</th><th>24H VOLUME</th><th>LIQUIDITY</th><th>WATCH</th></tr></thead>
              <tbody>
                {filtered.map((pool) => {
                  const change = Number(pool.attributes.price_change_percentage?.h24);
                  const isWatched = watchlist.includes(pool.id);
                  return <tr key={pool.id}>
                    <td><div className="pool-name">{pool.attributes.name ?? "Unknown pool"}</div><div className="pool-address">{pool.attributes.address ? `${pool.attributes.address.slice(0, 7)}…${pool.attributes.address.slice(-5)}` : "Solana DEX pool"}</div></td>
                    <td>{price(pool.attributes.base_token_price_usd)}</td>
                    <td className={Number.isFinite(change) && change >= 0 ? "positive" : "negative"}>{Number.isFinite(change) ? `${change > 0 ? "+" : ""}${change.toFixed(2)}%` : "—"}</td>
                    <td>{money(pool.attributes.volume_usd?.h24)}</td>
                    <td>{money(pool.attributes.reserve_in_usd)}</td>
                    <td><button className={`watch ${isWatched ? "active" : ""}`} onClick={() => toggleWatch(pool.id)} disabled={!connected} title={!connected ? "Connect a Solana wallet first" : "Toggle watchlist"}>{isWatched ? "★ Saved" : "☆ Save"}</button></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="watch-panel">
        <div><div className="eyebrow">PERSONAL SPACE</div><h2>My wallet watchlist</h2><p>{connected ? `Wallet ${walletId.slice(0, 5)}…${walletId.slice(-5)} · saved locally in this browser` : "Connect your Solana wallet to create a wallet-specific watchlist."}</p></div>
        {connected && watched.length > 0 ? <div className="watch-chips">{watched.map((pool) => <span key={pool.id}>{pool.attributes.name ?? pool.id}</span>)}</div> : <div className="watch-empty">{connected ? "Save a pool above to add it here." : "Wallet not connected"}</div>}
      </section>

      <footer><span>Solana Token Radar</span><span>Market data by CoinGecko · For research and information only, not financial advice.</span></footer>
    </main>
  );
}
