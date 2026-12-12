"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import PoolLifecycleChart, { type PoolHistorySnapshot } from "../components/PoolLifecycleChart";

type Pool = {
  id: string;
  base_token_image_url?: string | null;
  quote_token_image_url?: string | null;
  base_token_name?: string | null;
  base_token_symbol?: string | null;
  quote_token_name?: string | null;
  quote_token_symbol?: string | null;
  base_token_address?: string | null;
  quote_token_address?: string | null;
  dex_name?: string | null;
  attributes: {
    name?: string;
    address?: string;
    pool_created_at?: string;
    base_token_price_usd?: string;
    volume_usd?: { h24?: string };
    reserve_in_usd?: string;
    price_change_percentage?: { h24?: string };
  };
};

type ApiPayload = { data?: Pool[]; error?: string; detail?: string };
type TrackedPool = { address: string; name: string; tracked_at: string };
type PoolHistoryPayload = { snapshots?: PoolHistorySnapshot[]; error?: string };
type PoolDetailPayload = {
  data?: Pool & { attributes: Pool["attributes"] & Record<string, unknown> };
  chart?: number[][];
  chartError?: string | null;
  error?: string;
};
type TokenDetailPayload = {
  token?: { id?: string; attributes?: Record<string, unknown> } | null;
  tokenError?: string | null;
  pools?: Pool[];
  poolsError?: string | null;
  chart?: number[][];
  chartError?: string | null;
  address?: string;
  error?: string;
};
type WalletHolding = {
  network?: string;
  address: string;
  token_type?: string;
  name?: string | null;
  symbol?: string | null;
  image_url?: string | null;
  decimals?: number | null;
  balance_raw?: string | null;
  balance?: string | null;
  price_usd?: string | null;
  value_usd?: string | null;
  h24_price_change_percentage?: string | null;
  total_reserve_in_usd?: string | null;
};
type WalletBalancesPayload = {
  data?: {
    wallet_address?: string;
    total_value_usd?: string | null;
    total_holdings?: number;
    balances?: WalletHolding[];
  };
  error?: string;
  detail?: string;
};
type RiskLevel = "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";
type RiskAssessment = { level: RiskLevel; reasons: string[] };

const money = (value?: string | number | null) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(2)}`;
};

const price = (value?: string) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return n < 0.01 ? `$${n.toPrecision(4)}` : `$${n.toLocaleString("en-US", { maximumFractionDigits: 4 })}`;
};

const numeric = (value?: string | number | null) => {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const holdingBalance = (holding: WalletHolding) => {
  if (holding.balance !== null && holding.balance !== undefined) {
    const amount = Number(holding.balance);
    if (Number.isFinite(amount)) {
      return amount.toLocaleString("en-US", { maximumFractionDigits: 8 });
    }
  }
  const raw = Number(holding.balance_raw);
  const decimals = holding.decimals ?? 0;
  if (!Number.isFinite(raw)) return "—";
  return (raw / Math.pow(10, decimals)).toLocaleString("en-US", { maximumFractionDigits: 8 });
};

const holdingMoney = (value?: string | null) => {
  const amount = numeric(value);
  if (amount === null) return "—";

  const absolute = Math.abs(amount);
  // Portfolio rows always show a complete USD amount, not abbreviated K/M values.
  // Small values keep enough decimals to avoid scientific notation.
  const maxFractionDigits =
    absolute >= 1
      ? 2
      : Math.min(14, Math.max(2, Math.ceil(-Math.log10(absolute || 1)) + 2));

  const formatted = amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxFractionDigits,
    useGrouping: true,
  });

  return "$" + formatted;
};

const assessHoldingRisk = (holding: WalletHolding): RiskAssessment => {
  const liquidity = numeric(holding.total_reserve_in_usd);
  const change = numeric(holding.h24_price_change_percentage);
  const reasons: string[] = [];

  if (liquidity !== null && liquidity < 2_500) {
    reasons.push("Thanh khoản toàn pool dưới $2.5K");
    return { level: "HIGH", reasons };
  }
  if (liquidity !== null && liquidity < 10_000 && change !== null && Math.abs(change) >= 50) {
    reasons.push("Thanh khoản dưới $10K và biến động 24h từ 50%");
    return { level: "HIGH", reasons };
  }
  if (liquidity !== null && liquidity < 10_000) {
    reasons.push("Thanh khoản dưới $10K");
  }
  if (change !== null && Math.abs(change) >= 50) {
    reasons.push("Biến động giá 24h từ 50% trở lên");
  }
  if (reasons.length > 0) return { level: "MEDIUM", reasons };
  if (liquidity === null || change === null || numeric(holding.price_usd) === null) {
    return {
      level: "UNKNOWN",
      reasons: ["CoinGecko chưa có đủ dữ liệu giá, thanh khoản hoặc biến động"],
    };
  }
  return { level: "LOW", reasons: ["Không phát hiện tín hiệu theo các ngưỡng hiện tại"] };
};

const assessRisk = (pool: Pool): RiskAssessment => {
  const liquidity = numeric(pool.attributes.reserve_in_usd);
  const volume = numeric(pool.attributes.volume_usd?.h24);
  const change = numeric(pool.attributes.price_change_percentage?.h24);
  const reasons: string[] = [];

  if (liquidity !== null && liquidity < 10_000) {
    reasons.push("Liquidity below $10K");
  }
  if (volume !== null && volume < 10_000) {
    reasons.push("24h volume below $10K");
  }
  if (change !== null && Math.abs(change) >= 50) {
    reasons.push("24h price move of 50% or more");
  }

  const highRisk =
    (liquidity !== null && liquidity < 2_500) ||
    (liquidity !== null && liquidity < 10_000 && volume !== null && volume < 10_000) ||
    (liquidity !== null && liquidity < 25_000 && change !== null && Math.abs(change) >= 100);

  if (highRisk) return { level: "HIGH", reasons };
  if (reasons.length > 0) return { level: "MEDIUM", reasons };

  const missing: string[] = [];
  if (liquidity === null) missing.push("liquidity");
  if (volume === null) missing.push("24h volume");
  if (change === null) missing.push("24h price change");
  if (missing.length > 0) {
    return { level: "UNKNOWN", reasons: [`Missing data: ${missing.join(", ")}`] };
  }

  return { level: "LOW", reasons: ["No signal crossed the current thresholds"] };
};

const timeAgo = (value?: string) => {
  if (!value) return "Age unavailable";
  const createdAt = new Date(value).getTime();
  if (!Number.isFinite(createdAt)) return "Age unavailable";
  const minutes = Math.max(0, Math.floor((Date.now() - createdAt) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

const riskLabel = (level: RiskLevel) => {
  if (level === "HIGH") return "High signal";
  if (level === "MEDIUM") return "Caution";
  if (level === "UNKNOWN") return "Unknown";
  return "No flag";
};

function TokenAvatar({
  src,
  symbol,
  name,
  size = 30,
}: {
  src?: string | null;
  symbol?: string | null;
  name?: string | null;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const shortLabel = (symbol || name || "?").trim().slice(0, 2).toUpperCase();
  const fallback = shortLabel === "SO" ? "◎" : shortLabel;

  return (
    <span className="token-avatar" style={{ width: size, height: size, minWidth: size }}>
      {src && !failed ? (
        <img
          src={src}
          alt={name || symbol || "Token"}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="token-avatar-fallback">{fallback || "◎"}</span>
      )}
    </span>
  );
}

function PoolPriceChart({ candles }: { candles: number[][] }) {
  const points = candles
    .map((candle) => ({ time: candle[0], close: candle[4], volume: candle[5] }))
    .filter((point) => Number.isFinite(point.close) && point.close > 0);
  if (points.length < 2) return <div className="chart-empty">Not enough price points for this chart.</div>;

  const values = points.map((point) => point.close);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || Math.max(Math.abs(max) * 0.01, 1e-12);
  const width = 900;
  const height = 250;
  const padX = 18;
  const padY = 18;
  const coords = points.map((point, index) => {
    const x = padX + (index / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((point.close - min) / range) * (height - padY * 2);
    return { x, y };
  });
  const linePath = coords.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${height - padY} L ${coords[0].x} ${height - padY} Z`;
  const firstTime = new Date(points[0].time * 1000);
  const lastTime = new Date(points[points.length - 1].time * 1000);

  return (
    <div className="price-chart">
      <div className="chart-range-labels"><span>Low {price(String(min))}</span><span>High {price(String(max))}</span></div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Pool USD price history chart">
        <defs>
          <linearGradient id="pool-chart-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#b7f36b" stopOpacity=".28"/>
            <stop offset="100%" stopColor="#b7f36b" stopOpacity="0"/>
          </linearGradient>
        </defs>
        {[0.25,0.5,0.75].map((fraction) => (
          <line key={fraction} x1="0" x2={width} y1={padY + fraction * (height-padY*2)} y2={padY + fraction * (height-padY*2)} stroke="#293647" strokeDasharray="4 7"/>
        ))}
        <path d={areaPath} fill="url(#pool-chart-fill)"/>
        <path d={linePath} fill="none" stroke="#b7f36b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx={coords[coords.length-1].x} cy={coords[coords.length-1].y} r="5" fill="#b7f36b" stroke="#0e151f" strokeWidth="3"/>
      </svg>
      <div className="chart-range-labels"><span>{firstTime.toLocaleString()}</span><span>{lastTime.toLocaleString()}</span></div>
      <div className="chart-current"><span>Latest close</span><strong>{price(String(points[points.length-1].close))}</strong></div>
    </div>
  );
}

export default function Home() {
  const { publicKey, connected } = useWallet();
  const [activeTab, setActiveTab] = useState<"market" | "portfolio">("market");
  const [pools, setPools] = useState<Pool[]>([]);
  const [marketFeed, setMarketFeed] = useState<"trending" | "new">("trending");
  const [newPools, setNewPools] = useState<Pool[]>([]);
  const [newPoolPage, setNewPoolPage] = useState(1);
  const [newPoolsLoading, setNewPoolsLoading] = useState(false);
  const [newPoolsError, setNewPoolsError] = useState("");
  const [newPoolMinLiquidity, setNewPoolMinLiquidity] = useState("0");
  const [newPoolMinVolume, setNewPoolMinVolume] = useState("0");
  const [lastNewPoolsUpdated, setLastNewPoolsUpdated] = useState<Date | null>(null);
  const [trackedPools, setTrackedPools] = useState<TrackedPool[]>([]);
  const [trackedPoolsReady, setTrackedPoolsReady] = useState(false);
  const [poolHistory, setPoolHistory] = useState<PoolHistorySnapshot[]>([]);
  const [poolHistoryLoading, setPoolHistoryLoading] = useState(false);
  const [poolHistoryError, setPoolHistoryError] = useState("");
  const [poolTrackingBusy, setPoolTrackingBusy] = useState(false);
  const [poolTrackingMessage, setPoolTrackingMessage] = useState("");
  const [poolPage, setPoolPage] = useState(1);
  const [trendingDuration, setTrendingDuration] = useState<"5m" | "1h" | "6h" | "24h">("24h");
  const [lastMarketUpdated, setLastMarketUpdated] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [searchPools, setSearchPools] = useState<Pool[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [selectedPool, setSelectedPool] = useState<Pool | null>(null);
  const [poolDetail, setPoolDetail] = useState<PoolDetailPayload | null>(null);
  const [selectedHolding, setSelectedHolding] = useState<WalletHolding | null>(null);
  const [tokenDetail, setTokenDetail] = useState<TokenDetailPayload | null>(null);
  const [tokenDetailLoading, setTokenDetailLoading] = useState(false);
  const [tokenDetailError, setTokenDetailError] = useState("");
  const [tokenChartPeriod, setTokenChartPeriod] = useState("24H");
  const [poolDetailLoading, setPoolDetailLoading] = useState(false);
  const [poolDetailError, setPoolDetailError] = useState("");
  const [chartPeriod, setChartPeriod] = useState("24H");
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [minLiquidity, setMinLiquidity] = useState("0");
  const [minVolume, setMinVolume] = useState("0");
  const [maxChange, setMaxChange] = useState("0");
  const [sortBy, setSortBy] = useState("trending");
  const [riskOnly, setRiskOnly] = useState(false);
  const [walletHoldings, setWalletHoldings] = useState<WalletHolding[]>([]);
  const [walletTotalValueUsd, setWalletTotalValueUsd] = useState<string | null>(null);
  const [walletTotalHoldings, setWalletTotalHoldings] = useState(0);
  const [walletHoldingsPage, setWalletHoldingsPage] = useState(1);
  const [walletHoldingsLoading, setWalletHoldingsLoading] = useState(false);
  const [walletHoldingsError, setWalletHoldingsError] = useState("");
  const [walletSearch, setWalletSearch] = useState("");
  const [walletRiskOnly, setWalletRiskOnly] = useState(false);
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

  useEffect(() => {
    try {
      const saved = localStorage.getItem("str-pool-lifecycle-tracker-v1");
      const parsed = saved ? JSON.parse(saved) : [];
      if (Array.isArray(parsed)) {
        setTrackedPools(parsed.filter((item): item is TrackedPool =>
          item && typeof item.address === "string" && typeof item.name === "string"
        ).slice(0, 10));
      }
    } catch {
      setTrackedPools([]);
    } finally {
      setTrackedPoolsReady(true);
    }
  }, []);

  useEffect(() => {
    if (trackedPoolsReady) {
      localStorage.setItem("str-pool-lifecycle-tracker-v1", JSON.stringify(trackedPools));
    }
  }, [trackedPools, trackedPoolsReady]);

  const loadPools = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/pools?page=${poolPage}&duration=${trendingDuration}`, { cache: "no-store" });
      const payload: ApiPayload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to load market data");
      setPools(payload.data ?? []);
      setLastMarketUpdated(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error");
    } finally {
      setLoading(false);
    }
  }, [poolPage, trendingDuration]);

  useEffect(() => { void loadPools(); }, [loadPools]);

  const capturePoolSnapshot = useCallback(async (address: string) => {
    const response = await fetch("/api/pool-history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address }),
      cache: "no-store",
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Unable to record pool snapshot.");
    return payload.snapshot as PoolHistorySnapshot;
  }, []);

  const loadPoolHistory = useCallback(async (address: string) => {
    setPoolHistoryLoading(true);
    setPoolHistoryError("");
    try {
      const response = await fetch(`/api/pool-history?address=${encodeURIComponent(address)}`, { cache: "no-store" });
      const payload: PoolHistoryPayload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to load pool history.");
      setPoolHistory(payload.snapshots ?? []);
    } catch (err) {
      setPoolHistoryError(err instanceof Error ? err.message : "Unable to load pool history.");
    } finally {
      setPoolHistoryLoading(false);
    }
  }, []);

  const loadNewPools = useCallback(async () => {
    setNewPoolsLoading(true);
    setNewPoolsError("");
    try {
      const response = await fetch(`/api/new-pools?page=${newPoolPage}`, { cache: "no-store" });
      const payload: ApiPayload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to load new Solana pools.");
      setNewPools(payload.data ?? []);
      setLastNewPoolsUpdated(new Date());
    } catch (err) {
      setNewPoolsError(err instanceof Error ? err.message : "Unexpected error while loading new pools.");
    } finally {
      setNewPoolsLoading(false);
    }
  }, [newPoolPage]);

  useEffect(() => {
    if (marketFeed === "new") void loadNewPools();
  }, [marketFeed, loadNewPools]);

  const selectedPoolTracked = Boolean(selectedPool?.attributes.address && trackedPools.some((pool) => pool.address === selectedPool.attributes.address));

  useEffect(() => {
    const address = selectedPool?.attributes.address;
    if (!address || !selectedPoolTracked) {
      setPoolHistory([]);
      setPoolHistoryError("");
      setPoolHistoryLoading(false);
      return;
    }
    void loadPoolHistory(address);
  }, [selectedPool?.attributes.address, selectedPoolTracked, loadPoolHistory]);

  useEffect(() => {
    if (!trackedPoolsReady || trackedPools.length === 0 || activeTab !== "market" || marketFeed !== "new") return;
    let cancelled = false;
    const recordTrackedPools = async () => {
      await Promise.allSettled(trackedPools.map((pool) => capturePoolSnapshot(pool.address)));
      const selectedAddress = selectedPool?.attributes.address;
      if (!cancelled && selectedAddress && trackedPools.some((pool) => pool.address === selectedAddress)) {
        await loadPoolHistory(selectedAddress);
      }
    };
    void recordTrackedPools();
    const timer = window.setInterval(() => { void recordTrackedPools(); }, 15 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [trackedPoolsReady, trackedPools, activeTab, marketFeed, capturePoolSnapshot, loadPoolHistory, selectedPool?.attributes.address]);

  // Search token names, symbols, mint addresses and pool addresses against CoinGecko.
  // Debouncing prevents one API request per keystroke.
  useEffect(() => {
    const searchTerm = query.trim();
    if (!searchTerm) {
      setSearchPools([]);
      setSearchError("");
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError("");
      try {
        const response = await fetch(
          `/api/pools/search?query=${encodeURIComponent(searchTerm)}`,
          { cache: "no-store", signal: controller.signal }
        );
        const payload: ApiPayload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Không thể tìm kiếm token/pool.");
        setSearchPools(payload.data ?? []);
      } catch (err) {
        if (controller.signal.aborted) return;
        setSearchPools([]);
        setSearchError(err instanceof Error ? err.message : "Đã xảy ra lỗi khi tìm kiếm.");
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const loadWalletHoldings = useCallback(async () => {
    if (!walletId) {
      setWalletHoldings([]);
      setWalletTotalValueUsd(null);
      setWalletTotalHoldings(0);
      setWalletHoldingsError("");
      return;
    }

    setWalletHoldingsLoading(true);
    setWalletHoldingsError("");
    try {
      const params = new URLSearchParams({
        address: walletId,
        page: String(walletHoldingsPage),
      });
      const response = await fetch(`/api/wallet-holdings?${params.toString()}`, { cache: "no-store" });
      const payload: WalletBalancesPayload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Không thể tải dữ liệu ví.");
      if (!payload.data || !Array.isArray(payload.data.balances)) {
        throw new Error("CoinGecko trả về dữ liệu danh mục không đúng định dạng.");
      }
      setWalletHoldings(payload.data.balances);
      setWalletTotalValueUsd(payload.data.total_value_usd ?? null);
      setWalletTotalHoldings(payload.data.total_holdings ?? payload.data.balances.length);
    } catch (err) {
      setWalletHoldings([]);
      setWalletTotalValueUsd(null);
      setWalletTotalHoldings(0);
      setWalletHoldingsError(err instanceof Error ? err.message : "Đã xảy ra lỗi khi tải dữ liệu ví.");
    } finally {
      setWalletHoldingsLoading(false);
    }
  }, [walletId, walletHoldingsPage]);

  useEffect(() => {
    void loadWalletHoldings();
  }, [loadWalletHoldings]);

  const walletRiskSummary = useMemo(() => {
    const assessments = walletHoldings.map((holding) => assessHoldingRisk(holding));
    return {
      high: assessments.filter((item) => item.level === "HIGH").length,
      medium: assessments.filter((item) => item.level === "MEDIUM").length,
      unknown: assessments.filter((item) => item.level === "UNKNOWN").length,
    };
  }, [walletHoldings]);

  const filteredWalletHoldings = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    return walletHoldings
      .filter((holding) => {
        const name = (holding.name ?? "").toLowerCase();
        const symbol = (holding.symbol ?? "").toLowerCase();
        const address = holding.address.toLowerCase();
        const risk = assessHoldingRisk(holding);
        if (q && !name.includes(q) && !symbol.includes(q) && !address.includes(q)) return false;
        if (walletRiskOnly && (risk.level === "LOW" || risk.level === "UNKNOWN")) return false;
        return true;
      })
      .sort((a, b) => (numeric(b.value_usd) ?? -1) - (numeric(a.value_usd) ?? -1));
  }, [walletHoldings, walletSearch, walletRiskOnly]);

  const riskSummary = useMemo(() => {
    const assessments = pools.map((pool) => assessRisk(pool));
    return {
      high: assessments.filter((item) => item.level === "HIGH").length,
      medium: assessments.filter((item) => item.level === "MEDIUM").length,
      unknown: assessments.filter((item) => item.level === "UNKNOWN").length,
    };
  }, [pools]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const poolSource = q ? searchPools : pools;
    const minLiq = Number(minLiquidity);
    const minVol = Number(minVolume);
    const maxAbsChange = Number(maxChange);

    const result = poolSource.filter((pool) => {
      const searchableText = [
        pool.attributes.name,
        pool.attributes.address,
        pool.base_token_name,
        pool.base_token_symbol,
        pool.base_token_address,
        pool.quote_token_name,
        pool.quote_token_symbol,
        pool.quote_token_address,
        pool.dex_name,
      ].filter(Boolean).join(" ").toLowerCase();
      const volume = numeric(pool.attributes.volume_usd?.h24);
      const liquidity = numeric(pool.attributes.reserve_in_usd);
      const change = numeric(pool.attributes.price_change_percentage?.h24);
      const risk = assessRisk(pool);

      if (q && !searchableText.includes(q)) return false;
      if (minLiq > 0 && (liquidity === null || liquidity < minLiq)) return false;
      if (minVol > 0 && (volume === null || volume < minVol)) return false;
      if (maxAbsChange > 0 && (change === null || Math.abs(change) > maxAbsChange)) return false;
      if (riskOnly && (risk.level === "LOW" || risk.level === "UNKNOWN")) return false;
      return true;
    });

    if (sortBy === "trending") return result;

    return result.sort((a, b) => {
      const aVolume = numeric(a.attributes.volume_usd?.h24) ?? -1;
      const bVolume = numeric(b.attributes.volume_usd?.h24) ?? -1;
      const aLiquidity = numeric(a.attributes.reserve_in_usd) ?? -1;
      const bLiquidity = numeric(b.attributes.reserve_in_usd) ?? -1;
      const aChange = Math.abs(numeric(a.attributes.price_change_percentage?.h24) ?? -1);
      const bChange = Math.abs(numeric(b.attributes.price_change_percentage?.h24) ?? -1);

      if (sortBy === "liquidity") return bLiquidity - aLiquidity;
      if (sortBy === "change") return bChange - aChange;
      return bVolume - aVolume;
    });
  }, [pools, searchPools, query, minLiquidity, minVolume, maxChange, sortBy, riskOnly]);

  const filteredNewPools = useMemo(() => {
    const minLiq = Number(newPoolMinLiquidity);
    const minVol = Number(newPoolMinVolume);
    return newPools.filter((pool) => {
      const liquidity = numeric(pool.attributes.reserve_in_usd);
      const volume = numeric(pool.attributes.volume_usd?.h24);
      if (minLiq > 0 && (liquidity === null || liquidity < minLiq)) return false;
      if (minVol > 0 && (volume === null || volume < minVol)) return false;
      return true;
    });
  }, [newPools, newPoolMinLiquidity, newPoolMinVolume]);

  const newPoolPageNumbers = useMemo(() => {
    const first = newPoolPage <= 3 ? 1 : newPoolPage - 2;
    return Array.from({ length: 5 }, (_, index) => first + index);
  }, [newPoolPage]);

  const resetNewPoolFilters = () => {
    setNewPoolMinLiquidity("0");
    setNewPoolMinVolume("0");
  };

  const resetFilters = () => {
    setQuery("");
    setMinLiquidity("0");
    setMinVolume("0");
    setMaxChange("0");
    setSortBy("trending");
    setRiskOnly(false);
  };

  const openPoolDetails = (pool: Pool) => {
    setSelectedHolding(null);
    setTokenDetail(null);
    setSelectedPool(pool);
    setPoolDetail(null);
    setPoolDetailError("");
    setChartPeriod("24H");
  };

  const openHoldingDetails = (holding: WalletHolding) => {
    setSelectedPool(null);
    setPoolDetail(null);
    setSelectedHolding(holding);
    setTokenDetail(null);
    setTokenDetailError("");
    setTokenChartPeriod("24H");
  };

  const closeHoldingDetails = () => {
    setSelectedHolding(null);
    setTokenDetail(null);
    setTokenDetailError("");
    setTokenDetailLoading(false);
  };

  const closePoolDetails = () => {
    setSelectedPool(null);
    setPoolDetail(null);
    setPoolDetailError("");
    setPoolDetailLoading(false);
    setPoolTrackingMessage("");
  };

  const togglePoolLifecycleTracking = async () => {
    const address = selectedPool?.attributes.address;
    if (!address) {
      setPoolTrackingMessage("Pool address is not available, so it cannot be tracked.");
      return;
    }
    if (selectedPoolTracked) {
      setTrackedPools((current) => current.filter((pool) => pool.address !== address));
      setPoolTrackingMessage("Tracking stopped. Previously recorded snapshots remain stored.");
      return;
    }
    if (trackedPools.length >= 10) {
      setPoolTrackingMessage("You can track up to 10 pools. Remove one from the tracker list first.");
      return;
    }
    setPoolTrackingBusy(true);
    setPoolTrackingMessage("");
    try {
      await capturePoolSnapshot(address);
      setTrackedPools((current) => current.some((pool) => pool.address === address) ? current : [
        ...current,
        { address, name: selectedPool?.attributes.name ?? "Solana pool", tracked_at: new Date().toISOString() },
      ].slice(0, 10));
      setPoolTrackingMessage("Tracking started. The first real market snapshot has been saved.");
    } catch (err) {
      setPoolTrackingMessage(err instanceof Error ? err.message : "Could not start pool tracking.");
    } finally {
      setPoolTrackingBusy(false);
    }
  };

  useEffect(() => {
    const poolAddress = selectedPool?.attributes.address;
    if (!poolAddress) return;

    const controller = new AbortController();
    const params = new URLSearchParams();
    if (chartPeriod === "24H") {
      params.set("timeframe", "minute");
      params.set("aggregate", "15");
      params.set("limit", "96");
    } else if (chartPeriod === "7D") {
      params.set("timeframe", "hour");
      params.set("aggregate", "4");
      params.set("limit", "42");
    } else {
      params.set("timeframe", "day");
      params.set("aggregate", "1");
      params.set("limit", "30");
    }

    const loadDetail = async () => {
      setPoolDetailLoading(true);
      setPoolDetailError("");
      try {
        const response = await fetch(
          `/api/pools/${encodeURIComponent(poolAddress)}?${params.toString()}`,
          { cache: "no-store", signal: controller.signal }
        );
        const payload: PoolDetailPayload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Không thể tải chi tiết pool.");
        setPoolDetail(payload);
      } catch (err) {
        if (controller.signal.aborted) return;
        setPoolDetailError(err instanceof Error ? err.message : "Không thể tải chi tiết pool.");
      } finally {
        if (!controller.signal.aborted) setPoolDetailLoading(false);
      }
    };

    void loadDetail();
    return () => controller.abort();
  }, [selectedPool?.attributes.address, chartPeriod]);

  useEffect(() => {
    if (!selectedHolding) return;

    const NATIVE_SOL_ADDRESS = "11111111111111111111111111111111";
    const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";
    const tokenAddress =
      selectedHolding.token_type === "native" || selectedHolding.address === NATIVE_SOL_ADDRESS
        ? WRAPPED_SOL_MINT
        : selectedHolding.address;

    const controller = new AbortController();
    const params = new URLSearchParams();
    if (tokenChartPeriod === "24H") {
      params.set("timeframe", "minute");
      params.set("aggregate", "15");
      params.set("limit", "96");
    } else if (tokenChartPeriod === "7D") {
      params.set("timeframe", "hour");
      params.set("aggregate", "4");
      params.set("limit", "42");
    } else {
      params.set("timeframe", "day");
      params.set("aggregate", "1");
      params.set("limit", "30");
    }

    const loadTokenDetails = async () => {
      setTokenDetailLoading(true);
      setTokenDetailError("");
      try {
        const response = await fetch(
          `/api/tokens/${encodeURIComponent(tokenAddress)}?${params.toString()}`,
          { cache: "no-store", signal: controller.signal }
        );
        const payload: TokenDetailPayload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Không thể tải chi tiết token.");
        setTokenDetail(payload);
      } catch (err) {
        if (controller.signal.aborted) return;
        setTokenDetailError(err instanceof Error ? err.message : "Không thể tải chi tiết token.");
      } finally {
        if (!controller.signal.aborted) setTokenDetailLoading(false);
      }
    };

    void loadTokenDetails();
    return () => controller.abort();
  }, [selectedHolding?.address, selectedHolding?.token_type, tokenChartPeriod]);

  const openTokenPool = (pool: Pool) => {
    closeHoldingDetails();
    openPoolDetails(pool);
  };

  const toggleWatch = (poolId: string) => {
    if (!walletId) return;
    const next = watchlist.includes(poolId)
      ? watchlist.filter((id) => id !== poolId)
      : [...watchlist, poolId];
    setWatchlist(next);
    localStorage.setItem(`str-watchlist-${walletId}`, JSON.stringify(next));
  };

  const watched = pools.filter((pool) => watchlist.includes(pool.id));
  const totalVolume = pools.reduce((sum, pool) => sum + (numeric(pool.attributes.volume_usd?.h24) ?? 0), 0);
  const totalLiquidity = pools.reduce((sum, pool) => sum + (numeric(pool.attributes.reserve_in_usd) ?? 0), 0);

  const poolPageNumbers = useMemo(() => {
    const first = poolPage <= 3 ? 1 : poolPage - 2;
    return Array.from({ length: 5 }, (_, index) => first + index);
  }, [poolPage]);

  const marketInsights = useMemo(() => {
    const withVolume = pools.filter((pool) => numeric(pool.attributes.volume_usd?.h24) !== null);
    const highestVolume = [...withVolume].sort(
      (a, b) => (numeric(b.attributes.volume_usd?.h24) ?? -1) - (numeric(a.attributes.volume_usd?.h24) ?? -1)
    )[0] ?? null;
    const highestTurnover = pools
      .map((pool) => ({
        pool,
        volume: numeric(pool.attributes.volume_usd?.h24),
        liquidity: numeric(pool.attributes.reserve_in_usd),
      }))
      .filter((item) => item.volume !== null && item.liquidity !== null && item.liquidity >= 10_000 && item.liquidity > 0)
      .sort((a, b) => (b.volume! / b.liquidity!) - (a.volume! / a.liquidity!))[0] ?? null;
    const largestMove = pools
      .map((pool) => ({ pool, change: numeric(pool.attributes.price_change_percentage?.h24) }))
      .filter((item) => item.change !== null)
      .sort((a, b) => Math.abs(b.change!) - Math.abs(a.change!))[0] ?? null;
    const liquidityWatch = pools
      .map((pool) => ({ pool, liquidity: numeric(pool.attributes.reserve_in_usd), volume: numeric(pool.attributes.volume_usd?.h24) }))
      .filter((item) => item.liquidity !== null && item.volume !== null && item.liquidity < 10_000 && item.volume >= 10_000)
      .sort((a, b) => (b.volume! / Math.max(b.liquidity!, 1)) - (a.volume! / Math.max(a.liquidity!, 1)))[0] ?? null;
    return { highestVolume, highestTurnover, largestMove, liquidityWatch };
  }, [pools]);

  const portfolioAnalytics = useMemo(() => {
    const ranked = [...walletHoldings]
      .map((holding) => ({ holding, value: numeric(holding.value_usd), price: numeric(holding.price_usd) }))
      .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
    const priced = ranked.filter((item) => item.value !== null && item.price !== null);
    const walletTotal = numeric(walletTotalValueUsd);
    const loadedValue = ranked.reduce((sum, item) => sum + (item.value ?? 0), 0);
    const denominator = walletTotal !== null && walletTotal > 0 ? walletTotal : loadedValue;
    const topThreeValue = priced.slice(0, 3).reduce((sum, item) => sum + (item.value ?? 0), 0);
    return {
      pricedCount: priced.length,
      unpricedCount: Math.max(0, ranked.length - priced.length),
      coverage: ranked.length > 0 ? (priced.length / ranked.length) * 100 : 0,
      topThree: priced.slice(0, 3),
      topFive: priced.slice(0, 5),
      topThreeShare: denominator > 0 ? (topThreeValue / denominator) * 100 : null,
      usesWalletTotal: walletTotal !== null && walletTotal > 0,
    };
  }, [walletHoldings, walletTotalValueUsd]);

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-mark">◈</span> SOLANA <b>TOKEN RADAR</b></a>
        <div className="top-actions">
          <span className="network-pill"><i /> SOLANA MAINNET</span>
          <WalletMultiButton />
        </div>
      </header>

      <nav className="app-tabs" role="tablist" aria-label="Solana Token Radar sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "market"}
          className={`app-tab ${activeTab === "market" ? "active" : ""}`}
          onClick={() => setActiveTab("market")}
        >
          <span className="app-tab-icon">◈</span>
          <span><strong>Market</strong><small>Trending pools & insights</small></span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "portfolio"}
          className={`app-tab ${activeTab === "portfolio" ? "active" : ""}`}
          onClick={() => setActiveTab("portfolio")}
        >
          <span className="app-tab-icon">▦</span>
          <span><strong>Portfolio</strong><small>Wallet intelligence</small></span>
          {connected && <i className="app-tab-status" aria-label="Wallet connected" />}
        </button>
      </nav>

      {activeTab === "market" && (
        <>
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

      <section className="market-feed-switcher" aria-label="Market discovery feeds">
        <button
          type="button"
          className={`market-feed-tab ${marketFeed === "trending" ? "active" : ""}`}
          aria-pressed={marketFeed === "trending"}
          onClick={() => setMarketFeed("trending")}
        >
          <strong>Trending Pools</strong>
          <span>Currently active markets</span>
        </button>
        <button
          type="button"
          className={`market-feed-tab ${marketFeed === "new" ? "active" : ""}`}
          aria-pressed={marketFeed === "new"}
          onClick={() => setMarketFeed("new")}
        >
          <strong>New Pools</strong>
          <span>Recently created · 48h</span>
        </button>
      </section>

      {marketFeed === "trending" && <>
      <section className="risk-overview">
        <div className="risk-overview-copy">
          <div className="eyebrow">MARKET RISK SCAN</div>
          <h2>Risk signals in loaded pools</h2>
          <p>Heuristic flags based on liquidity, 24h volume and price movement.</p>
        </div>
        <div className="risk-counts">
          <div className="risk-count high"><strong>{loading ? "…" : riskSummary.high}</strong><span>HIGH SIGNAL</span></div>
          <div className="risk-count medium"><strong>{loading ? "…" : riskSummary.medium}</strong><span>CAUTION</span></div>
          <div className="risk-count total"><strong>{loading ? "…" : riskSummary.high + riskSummary.medium}</strong><span>FLAGGED</span></div>
          <div className="risk-count unknown"><strong>{loading ? "…" : riskSummary.unknown}</strong><span>UNKNOWN</span></div>
        </div>
      </section>


      <section className="market-insights">
        <div className="section-heading insights-heading">
          <div>
            <div className="eyebrow">LIVE DATA INTERPRETATION</div>
            <h2>Market insights</h2>
            <p>Highlights calculated from the CoinGecko pools currently loaded below.</p>
          </div>
          <div className="insight-updated">
            <span className="live-dot" />
            {lastMarketUpdated ? `Updated ${lastMarketUpdated.toLocaleTimeString()}` : "Waiting for market data"}
          </div>
        </div>
        {loading ? (
          <div className="insight-empty">Analyzing loaded Solana pools…</div>
        ) : pools.length === 0 ? (
          <div className="insight-empty">Insights will appear when pool data is available.</div>
        ) : (
          <div className="insight-grid">
            <article className="insight-card">
              <span className="insight-kicker">HIGHEST 24H VOLUME</span>
              {marketInsights.highestVolume ? <>
                <strong>{marketInsights.highestVolume.attributes.name ?? "Solana pool"}</strong>
                <b>{money(marketInsights.highestVolume.attributes.volume_usd?.h24)}</b>
                <small>Largest reported trading volume in this loaded pool set.</small>
              </> : <small>Volume data is unavailable for the loaded pools.</small>}
            </article>
            <article className="insight-card">
              <span className="insight-kicker">VOLUME / LIQUIDITY</span>
              {marketInsights.highestTurnover ? <>
                <strong>{marketInsights.highestTurnover.pool.attributes.name ?? "Solana pool"}</strong>
                <b>{((marketInsights.highestTurnover.volume! / marketInsights.highestTurnover.liquidity!) * 100).toFixed(1)}%</b>
                <small>24h volume relative to pool liquidity. A comparison metric, not slippage or net flows.</small>
              </> : <small>No pool has enough reported liquidity and volume data for this comparison.</small>}
            </article>
            <article className="insight-card">
              <span className="insight-kicker">LARGEST 24H MOVE</span>
              {marketInsights.largestMove ? <>
                <strong>{marketInsights.largestMove.pool.attributes.name ?? "Solana pool"}</strong>
                <b className={marketInsights.largestMove.change! >= 0 ? "positive" : "negative"}>{marketInsights.largestMove.change! > 0 ? "+" : ""}{marketInsights.largestMove.change!.toFixed(2)}%</b>
                <small>Largest absolute price movement among loaded pools.</small>
              </> : <small>Price-change data is unavailable for the loaded pools.</small>}
            </article>
            <article className="insight-card insight-watch">
              <span className="insight-kicker">LIQUIDITY WATCH</span>
              {marketInsights.liquidityWatch ? <>
                <strong>{marketInsights.liquidityWatch.pool.attributes.name ?? "Solana pool"}</strong>
                <b>{money(marketInsights.liquidityWatch.liquidity)}</b>
                <small>Liquidity below $10K while reported 24h volume is at least $10K. Review the pool context.</small>
              </> : <small>No pool in the loaded set currently matches this watch condition.</small>}
            </article>
          </div>
        )}
        <div className="insight-scope">Scope: {pools.length} loaded pools from CoinGecko Onchain API. This is not a complete scan of every Solana pool.</div>
      </section>
      </>}

      {marketFeed === "trending" && <section className="content-card">
        <div className="section-heading trending-section-heading">
          <div><div className="eyebrow">DISCOVER</div><h2>Trending Solana Pools</h2><p>Liquidity pools currently trending on Solana, ranked by CoinGecko for the selected time window. Each row is a pool, not a unique token.</p></div>
          <div className="trending-header-controls">
            <label className="trending-duration-control">
              <span>TREND WINDOW</span>
              <select
                value={trendingDuration}
                onChange={(event) => {
                  setPoolPage(1);
                  setTrendingDuration(event.target.value as "5m" | "1h" | "6h" | "24h");
                }}
              >
                <option value="5m">Last 5 minutes</option>
                <option value="1h">Last 1 hour</option>
                <option value="6h">Last 6 hours</option>
                <option value="24h">Last 24 hours</option>
              </select>
            </label>
            <button className="refresh" onClick={() => void loadPools()} disabled={loading}>{loading ? "Loading…" : "↻ Refresh data"}</button>
          </div>
        </div>

        <div className="filter-panel">
          <div className="filter-title-row">
            <div><div className="eyebrow">REFINE RESULTS</div><h3>Market filters</h3></div>
            <button className="reset-filters" onClick={resetFilters}>Reset filters</button>
          </div>
          <div className="filter-grid">
            <label className="filter-control">
              <span>MIN. LIQUIDITY</span>
              <select value={minLiquidity} onChange={(event) => setMinLiquidity(event.target.value)}>
                <option value="0">Any liquidity</option>
                <option value="2500">$2.5K+</option>
                <option value="5000">$5K+</option>
                <option value="10000">$10K+</option>
                <option value="50000">$50K+</option>
                <option value="100000">$100K+</option>
              </select>
            </label>
            <label className="filter-control">
              <span>MIN. 24H VOLUME</span>
              <select value={minVolume} onChange={(event) => setMinVolume(event.target.value)}>
                <option value="0">Any volume</option>
                <option value="1000">$1K+</option>
                <option value="5000">$5K+</option>
                <option value="10000">$10K+</option>
                <option value="50000">$50K+</option>
                <option value="100000">$100K+</option>
              </select>
            </label>
            <label className="filter-control">
              <span>MAX. ABS. 24H CHANGE</span>
              <select value={maxChange} onChange={(event) => setMaxChange(event.target.value)}>
                <option value="0">No limit</option>
                <option value="25">Within ±25%</option>
                <option value="50">Within ±50%</option>
                <option value="100">Within ±100%</option>
                <option value="200">Within ±200%</option>
              </select>
            </label>
            <label className="filter-control">
              <span>SORT WITHIN PAGE</span>
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                <option value="trending">CoinGecko trending rank</option>
                <option value="volume">24h volume: high to low</option>
                <option value="liquidity">Liquidity: high to low</option>
                <option value="change">Largest 24h movement</option>
              </select>
            </label>
          </div>
          <div className="filter-bottom-row">
            <label className="risk-toggle">
              <input type="checkbox" checked={riskOnly} onChange={(event) => setRiskOnly(event.target.checked)} />
              <span>Show pools with risk flags only</span>
            </label>
            <span className="result-count">Showing {filtered.length} of {pools.length} pools · Page {poolPage} · {trendingDuration}</span>
          </div>
        </div>

        <div className="toolbar">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search token name, symbol, mint or pool address…"
            aria-label="Search Solana tokens and pools"
          />
          <span className="result-count">
            {searching ? "Searching CoinGecko…" : query.trim() ? `${filtered.length} search results` : `${filtered.length} markets`}
          </span>
        </div>
        {error && !query.trim() && <div className="error-box"><b>Market data unavailable</b><span>{error}</span><small>Check your API key and plan access, then refresh.</small></div>}
        {searchError && <div className="error-box"><b>Search unavailable</b><span>{searchError}</span><small>Try again with a token symbol, token name or mint address.</small></div>}
        {loading && !query.trim() && <div className="empty">Connecting to CoinGecko…</div>}
        {searching && <div className="empty">Searching Solana token names, symbols and pool addresses…</div>}
        {!loading && !searching && !error && !searchError && filtered.length === 0 && <div className="empty">{query.trim() ? "No Solana pools found for this token or address. Try the token symbol, full name or mint address." : "No pools match these filters. Try lowering the thresholds or reset filters."}</div>}
        {!loading && !error && filtered.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>POOL / DEX</th><th>PRICE (USD)</th><th>24H CHANGE</th><th>24H VOLUME</th><th>LIQUIDITY</th><th>RISK SIGNAL</th><th>WATCH</th></tr></thead>
              <tbody>
                {filtered.map((pool) => {
                  const change = numeric(pool.attributes.price_change_percentage?.h24);
                  const isWatched = watchlist.includes(pool.id);
                  const risk = assessRisk(pool);
                  return <tr
                    key={pool.id}
                    className="pool-row-clickable"
                    tabIndex={0}
                    role="button"
                    aria-label={`View details for ${pool.attributes.name ?? "Solana pool"}`}
                    onClick={() => openPoolDetails(pool)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openPoolDetails(pool);
                      }
                    }}
                  >
                    <td>
                      <div className="asset-cell pool-asset-cell">
                        <div className="token-pair-icons">
                          <TokenAvatar
                            src={pool.base_token_image_url}
                            symbol={pool.base_token_symbol}
                            name={pool.base_token_name}
                            size={30}
                          />
                          {pool.quote_token_image_url && (
                            <TokenAvatar
                              src={pool.quote_token_image_url}
                              symbol={pool.quote_token_symbol}
                              name={pool.quote_token_name}
                              size={25}
                            />
                          )}
                        </div>
                        <div>
                          <div className="pool-name">{pool.attributes.name ?? "Unknown pool"}</div>
                          <div className="pool-address">{pool.attributes.address ? `${pool.attributes.address.slice(0, 7)}…${pool.attributes.address.slice(-5)}` : "Solana DEX pool"}</div>
                        </div>
                      </div>
                    </td>
                    <td>{price(pool.attributes.base_token_price_usd)}</td>
                    <td className={change !== null && change >= 0 ? "positive" : "negative"}>{change !== null ? `${change > 0 ? "+" : ""}${change.toFixed(2)}%` : "—"}</td>
                    <td>{money(pool.attributes.volume_usd?.h24)}</td>
                    <td>{money(pool.attributes.reserve_in_usd)}</td>
                    <td>
                      <div className={`risk-badge ${risk.level.toLowerCase()}`}>{risk.level === "HIGH" ? "▲" : risk.level === "MEDIUM" ? "!" : "✓"} {riskLabel(risk.level)}</div>
                      {risk.level !== "LOW" && <div className="risk-reasons" title={risk.reasons.join(" · ")}>{risk.reasons.join(" · ")}</div>}
                    </td>
                    <td><button className={`watch ${isWatched ? "active" : ""}`} onClick={(event) => { event.stopPropagation(); toggleWatch(pool.id); }} disabled={!connected} title={!connected ? "Connect a Solana wallet first" : "Toggle watchlist"}>{isWatched ? "★ Saved" : "☆ Save"}</button></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        )}
        {!query.trim() && (
          <div className="pool-pagination">
            <div className="pool-pagination-summary">
              <strong>Page {poolPage}</strong>
              <span>{pools.length} trending pools loaded · up to 20 per API page</span>
            </div>
            <div className="pool-page-controls" aria-label="Pool result pages">
              <button
                type="button"
                className="pool-page-arrow"
                disabled={loading || poolPage <= 1}
                onClick={() => setPoolPage((current) => Math.max(1, current - 1))}
                aria-label="Previous page"
              >‹</button>
              {poolPage > 3 && <>
                <button type="button" className="pool-page-number" disabled={loading} onClick={() => setPoolPage(1)}>1</button>
                <span className="pool-page-ellipsis">…</span>
              </>}
              {poolPageNumbers.map((pageNumber) => (
                <button
                  key={pageNumber}
                  type="button"
                  className={`pool-page-number ${poolPage === pageNumber ? "active" : ""}`}
                  aria-current={poolPage === pageNumber ? "page" : undefined}
                  disabled={loading}
                  onClick={() => setPoolPage(pageNumber)}
                >{pageNumber}</button>
              ))}
              <button
                type="button"
                className="pool-page-arrow"
                disabled={loading || pools.length < 20}
                onClick={() => setPoolPage((current) => current + 1)}
                aria-label="Next page"
                title={pools.length < 20 ? "No more results reported on this page" : "Next page"}
              >›</button>
            </div>
          </div>
        )}
        {poolPage > 1 && pools.length === 0 && !loading && !query.trim() && (
          <div className="empty">No pools were returned for page {poolPage}. Go back to a previous page to continue browsing.</div>
        )}
        <div className="risk-disclaimer"><strong>Risk scan is informational only.</strong> Flags are simple market-data heuristics, not a token audit, contract-risk assessment, or guarantee of safety. Low liquidity and sharp price moves can change quickly.</div>
      </section>}

      {marketFeed === "new" && (
        <section className="content-card new-pools-panel">
          <div className="section-heading trending-section-heading">
            <div>
              <div className="eyebrow">NEW POOL DISCOVERY</div>
              <h2>Recently created Solana pools</h2>
              <p>Explore liquidity pools created in the last 48 hours. Newness is a discovery signal, not proof of quality or safety.</p>
            </div>
            <div className="trending-header-controls">
              <div className="insight-updated">
                <span className="live-dot" />
                {lastNewPoolsUpdated ? `Updated ${lastNewPoolsUpdated.toLocaleTimeString()}` : "Waiting for new-pool data"}
              </div>
              <button className="refresh" onClick={() => void loadNewPools()} disabled={newPoolsLoading}>
                {newPoolsLoading ? "Loading…" : "↻ Refresh new pools"}
              </button>
            </div>
          </div>

          <div className="new-pool-context">
            <div><strong>48-hour discovery window</strong><span>CoinGecko's New Pools endpoint returns pools created in the past 48 hours.</span></div>
            <div><strong>{newPools.length}</strong><span>New pools returned on page {newPoolPage}, up to 20 per page.</span></div>
            <div><strong>{filteredNewPools.length}</strong><span>Match the current liquidity and volume filters on this page.</span></div>
          </div>

          <div className="lifecycle-watchlist">
            <div className="lifecycle-watchlist-heading">
              <div><div className="eyebrow">POOL LIFECYCLE TRACKER</div><strong>Tracking {trackedPools.length} / 10 pools</strong></div>
              <span>Real snapshots · every 15 minutes</span>
            </div>
            {trackedPools.length > 0 ? (
              <div className="lifecycle-watchlist-items">
                {trackedPools.map((pool) => (
                  <div className="lifecycle-watchlist-item" key={pool.address}>
                    <span>{pool.name}</span>
                    <small>{pool.address.slice(0, 7)}…{pool.address.slice(-5)}</small>
                    <button type="button" onClick={() => setTrackedPools((current) => current.filter((item) => item.address !== pool.address))} aria-label={"Stop tracking " + pool.name}>×</button>
                  </div>
                ))}
              </div>
            ) : (
              <p>Open any pool and choose “Track lifecycle” to start collecting real market snapshots.</p>
            )}
            <small className="lifecycle-watchlist-note">Automatic collection runs while this Market → New Pools workspace is open in your browser. Historical data starts from the first saved observation.</small>
          </div>

          <div className="filter-panel">
            <div className="filter-title-row">
              <div><div className="eyebrow">QUALITY CONTEXT</div><h3>Narrow the discovery feed</h3></div>
              <button className="reset-filters" onClick={resetNewPoolFilters}>Reset filters</button>
            </div>
            <div className="filter-grid new-pool-filter-grid">
              <label className="filter-control">
                <span>MIN. LIQUIDITY</span>
                <select value={newPoolMinLiquidity} onChange={(event) => setNewPoolMinLiquidity(event.target.value)}>
                  <option value="0">Any liquidity</option>
                  <option value="2500">$2.5K+</option>
                  <option value="5000">$5K+</option>
                  <option value="10000">$10K+</option>
                  <option value="50000">$50K+</option>
                  <option value="100000">$100K+</option>
                </select>
              </label>
              <label className="filter-control">
                <span>MIN. 24H VOLUME</span>
                <select value={newPoolMinVolume} onChange={(event) => setNewPoolMinVolume(event.target.value)}>
                  <option value="0">Any volume</option>
                  <option value="1000">$1K+</option>
                  <option value="5000">$5K+</option>
                  <option value="10000">$10K+</option>
                  <option value="50000">$50K+</option>
                  <option value="100000">$100K+</option>
                </select>
              </label>
              <div className="new-pool-filter-note">Filters apply to the pools loaded on the current API page. They do not silently fetch the entire Solana market.</div>
            </div>
          </div>

          {newPoolsError && <div className="error-box"><b>New pool feed unavailable</b><span>{newPoolsError}</span><small>Check the CoinGecko API plan and refresh.</small></div>}
          {newPoolsLoading && <div className="empty">Loading recently created Solana pools…</div>}
          {!newPoolsLoading && !newPoolsError && filteredNewPools.length === 0 && (
            <div className="empty">{newPools.length === 0 ? "No new pools were returned for this page." : "No pools on this page match these filters. Lower the thresholds or reset filters."}</div>
          )}
          {!newPoolsLoading && !newPoolsError && filteredNewPools.length > 0 && (
            <div className="table-wrap">
              <table className="new-pools-table">
                <thead><tr><th>POOL / DEX</th><th>POOL AGE</th><th>PRICE (USD)</th><th>24H CHANGE</th><th>24H VOLUME</th><th>LIQUIDITY</th><th>MARKET SIGNAL</th></tr></thead>
                <tbody>
                  {filteredNewPools.map((pool) => {
                    const change = numeric(pool.attributes.price_change_percentage?.h24);
                    const risk = assessRisk(pool);
                    return (
                      <tr
                        key={pool.id}
                        className="pool-row-clickable"
                        tabIndex={0}
                        role="button"
                        aria-label={`View details for new pool ${pool.attributes.name ?? "Solana pool"}`}
                        onClick={() => openPoolDetails(pool)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            openPoolDetails(pool);
                          }
                        }}
                      >
                        <td>
                          <div className="asset-cell pool-asset-cell">
                            <div className="token-pair-icons">
                              <TokenAvatar src={pool.base_token_image_url} symbol={pool.base_token_symbol} name={pool.base_token_name} size={30} />
                              {pool.quote_token_image_url && <TokenAvatar src={pool.quote_token_image_url} symbol={pool.quote_token_symbol} name={pool.quote_token_name} size={25} />}
                            </div>
                            <div>
                              <div className="pool-name">{pool.attributes.name ?? "Unknown pool"}</div>
                              <div className="pool-address">{pool.dex_name ?? "Solana DEX"} · {pool.attributes.address ? `${pool.attributes.address.slice(0, 7)}…${pool.attributes.address.slice(-5)}` : "Pool address unavailable"}</div>
                            </div>
                          </div>
                        </td>
                        <td><strong className="pool-age">{timeAgo(pool.attributes.pool_created_at)}</strong><div className="pool-address">{pool.attributes.pool_created_at ? new Date(pool.attributes.pool_created_at).toLocaleString() : "Creation time unavailable"}</div></td>
                        <td>{price(pool.attributes.base_token_price_usd)}</td>
                        <td className={change !== null && change >= 0 ? "positive" : change !== null ? "negative" : "muted-value"}>{change !== null ? `${change > 0 ? "+" : ""}${change.toFixed(2)}%` : "—"}</td>
                        <td>{money(pool.attributes.volume_usd?.h24)}</td>
                        <td>{money(pool.attributes.reserve_in_usd)}</td>
                        <td>
                          <div className={`risk-badge ${risk.level.toLowerCase()}`}>{risk.level === "HIGH" ? "▲" : risk.level === "MEDIUM" ? "!" : risk.level === "UNKNOWN" ? "?" : "✓"} {risk.level === "LOW" ? "No flag" : risk.level === "UNKNOWN" ? "Unknown" : risk.level === "HIGH" ? "High signal" : "Caution"}</div>
                          {risk.level !== "LOW" && <div className="risk-reasons">{risk.reasons.join(" · ")}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="pool-pagination">
            <div className="pool-pagination-summary">
              <strong>New pools · Page {newPoolPage}</strong>
              <span>{newPools.length} returned · 20 maximum per API page · newest first</span>
            </div>
            <div className="pool-page-controls" aria-label="New pool result pages">
              <button type="button" className="pool-page-arrow" disabled={newPoolsLoading || newPoolPage <= 1} onClick={() => setNewPoolPage((current) => Math.max(1, current - 1))} aria-label="Previous new pools page">‹</button>
              {newPoolPage > 3 && <>
                <button type="button" className="pool-page-number" disabled={newPoolsLoading} onClick={() => setNewPoolPage(1)}>1</button>
                <span className="pool-page-ellipsis">…</span>
              </>}
              {newPoolPageNumbers.map((pageNumber) => (
                <button key={pageNumber} type="button" className={`pool-page-number ${newPoolPage === pageNumber ? "active" : ""}`} aria-current={newPoolPage === pageNumber ? "page" : undefined} disabled={newPoolsLoading} onClick={() => setNewPoolPage(pageNumber)}>{pageNumber}</button>
              ))}
              <button type="button" className="pool-page-arrow" disabled={newPoolsLoading || newPools.length < 20} onClick={() => setNewPoolPage((current) => current + 1)} aria-label="Next new pools page" title={newPools.length < 20 ? "No more results reported on this page" : "Next page"}>›</button>
            </div>
          </div>
          <div className="risk-disclaimer"><strong>Discovery is not a safety endorsement.</strong> New-pool age, liquidity, volume and market signals are informational only. They are not a contract audit, honeypot check, or guarantee that a token is safe or unsafe.</div>
        </section>
      )}

      <section className="watch-panel">
        <div><div className="eyebrow">PERSONAL SPACE</div><h2>My wallet watchlist</h2><p>{connected ? `Wallet ${walletId.slice(0, 5)}…${walletId.slice(-5)} · saved locally in this browser` : "Connect your Solana wallet to create a wallet-specific watchlist."}</p></div>
        {connected && watched.length > 0 ? <div className="watch-chips">{watched.map((pool) => <span key={pool.id}>{pool.attributes.name ?? pool.id}</span>)}</div> : <div className="watch-empty">{connected ? "Save a pool above to add it here." : "Wallet not connected"}</div>}
      </section>


        </>
      )}

      {activeTab === "portfolio" && (
        <>

      <section className="portfolio-page-intro">
        <div>
          <div className="eyebrow">WALLET-AWARE SOLANA MARKET INTELLIGENCE</div>
          <h1>Your portfolio,<br /><span>with market context.</span></h1>
          <p>Connect a Solana wallet to understand asset allocation, data coverage, liquidity context and the markets behind each holding.</p>
        </div>
        <div className="portfolio-intro-note">
          <strong>READ-ONLY WALLET VIEW</strong>
          <span>Only your public wallet address is used for balance lookup. No signing or transactions required.</span>
          <small>Powered by CoinGecko Onchain API</small>
        </div>
      </section>
      <section className="wallet-portfolio">
        <div className="wallet-portfolio-heading">
          <div>
            <div className="eyebrow">ONCHAIN WALLET INTELLIGENCE</div>
            <h2>My Solana portfolio</h2>
            <p>
              {connected
                ? `Read-only balance view for ${walletId.slice(0, 5)}…${walletId.slice(-5)}`
                : "Connect Phantom or Solflare to inspect your on-chain holdings."}
            </p>
          </div>
          {connected && (
            <button className="refresh" onClick={() => void loadWalletHoldings()} disabled={walletHoldingsLoading}>
              {walletHoldingsLoading ? "Loading…" : "↻ Refresh wallet"}
            </button>
          )}
        </div>

        {!connected && (
          <div className="wallet-connect-hint">
            Connect your Solana wallet above to view token balances, USD values, liquidity and portfolio risk signals.
          </div>
        )}

        {connected && (
          <>
            <div className="portfolio-intelligence">
              <div className="portfolio-intelligence-heading">
                <div>
                  <div className="eyebrow">PORTFOLIO INTELLIGENCE</div>
                  <h3>Understand your allocation</h3>
                  <p>Calculated from CoinGecko wallet balances and the market data currently available for each asset.</p>
                </div>
                <span className="coverage-pill">{portfolioAnalytics.coverage.toFixed(0)}% priced coverage</span>
              </div>
              <div className="portfolio-insight-grid">
                <article className="portfolio-insight-card concentration-card">
                  <span className="insight-kicker">TOP 3 CONCENTRATION</span>
                  <strong>{walletHoldingsPage === 1 && portfolioAnalytics.topThreeShare !== null ? `${portfolioAnalytics.topThreeShare.toFixed(1)}%` : "—"}</strong>
                  <small>{walletHoldingsPage === 1 ? "Share of total reported wallet value held by the three largest priced assets." : "Return to page 1 to view the largest portfolio positions."}</small>
                </article>
                <article className="portfolio-insight-card">
                  <span className="insight-kicker">MARKET DATA COVERAGE</span>
                  <strong>{portfolioAnalytics.pricedCount} / {walletHoldings.length}</strong>
                  <small>Holdings on this page with both a reported USD price and value.</small>
                </article>
                <article className="portfolio-insight-card">
                  <span className="insight-kicker">UNPRICED / INCOMPLETE</span>
                  <strong>{portfolioAnalytics.unpricedCount}</strong>
                  <small>Holdings on this page missing a usable USD price or position value.</small>
                </article>
              </div>
              <div className="allocation-panel">
                <div className="allocation-panel-heading">
                  <div><strong>Largest asset allocations</strong><small>{portfolioAnalytics.usesWalletTotal ? "Share of CoinGecko-reported total wallet value" : "Share of priced holdings returned on this page"}</small></div>
                  <span>{walletTotalHoldings} total holdings</span>
                </div>
                {walletHoldingsPage !== 1 ? (
                  <div className="allocation-empty">Allocation ranking is shown on page 1, where CoinGecko returns the largest holdings first.</div>
                ) : portfolioAnalytics.topFive.length === 0 ? (
                  <div className="allocation-empty">No priced holdings are available to calculate allocation yet.</div>
                ) : (
                  <div className="allocation-list">
                    {portfolioAnalytics.topFive.map(({holding, value}, index) => {
                      const total = numeric(walletTotalValueUsd) ?? walletHoldings.reduce((sum, item) => sum + (numeric(item.value_usd) ?? 0), 0);
                      const share = total > 0 ? ((value ?? 0) / total) * 100 : 0;
                      return (
                        <div className="allocation-row" key={`${holding.address}-allocation`}>
                          <div className="allocation-label">
                            <span>{index + 1}</span>
                            <TokenAvatar src={holding.image_url} symbol={holding.symbol} name={holding.name} size={25} />
                            <strong>{holding.name || holding.symbol || "Unknown asset"}</strong>
                            <small>{holding.symbol ?? "TOKEN"}</small>
                            <b>{share.toFixed(2)}%</b>
                          </div>
                          <div className="allocation-track"><i style={{width: `${Math.min(100, Math.max(0, share))}%`}} /></div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="portfolio-intelligence-note">
                Concentration and coverage are descriptive portfolio metrics, not recommendations. Values may be incomplete for unindexed assets; the wallet list is paginated at 100 holdings per page.
              </div>
            </div>

            <div className="wallet-metrics">
              <article className="wallet-metric-card">
                <span>PORTFOLIO VALUE</span>
                <strong>{walletHoldingsLoading ? "…" : holdingMoney(walletTotalValueUsd)}</strong>
                <small>Estimated USD value on Solana</small>
              </article>
              <article className="wallet-metric-card">
                <span>TOKEN HOLDINGS</span>
                <strong>{walletHoldingsLoading ? "…" : walletTotalHoldings}</strong>
                <small>CoinGecko-reported assets</small>
              </article>
              <article className="wallet-metric-card">
                <span>HIGH RISK SIGNALS</span>
                <strong className="high-number">{walletHoldingsLoading ? "…" : walletRiskSummary.high}</strong>
                <small>Within the current page</small>
              </article>
              <article className="wallet-metric-card">
                <span>CAUTION / UNKNOWN</span>
                <strong className="caution-number">{walletHoldingsLoading ? "…" : walletRiskSummary.medium + walletRiskSummary.unknown}</strong>
                <small>Need closer review or more data</small>
              </article>
            </div>

            {walletHoldingsError && (
              <div className="error-box wallet-error">
                <b>Wallet data unavailable</b>
                <span>{walletHoldingsError}</span>
                <small>Make sure the CoinGecko Analyst API key is active and try refreshing.</small>
              </div>
            )}

            {walletHoldingsLoading && !walletHoldingsError && (
              <div className="empty">Reading Solana wallet balances through CoinGecko…</div>
            )}

            {!walletHoldingsLoading && !walletHoldingsError && (
              <>
                <div className="wallet-controls">
                  <input
                    value={walletSearch}
                    onChange={(event) => setWalletSearch(event.target.value)}
                    placeholder="Search token, symbol or mint address…"
                  />
                  <label className="risk-toggle">
                    <input
                      type="checkbox"
                      checked={walletRiskOnly}
                      onChange={(event) => setWalletRiskOnly(event.target.checked)}
                    />
                    <span>Show risk flags only</span>
                  </label>
                  <span className="result-count">
                    Showing {filteredWalletHoldings.length} of {walletTotalHoldings} holdings
                  </span>
                </div>

                {filteredWalletHoldings.length === 0 ? (
                  <div className="empty">
                    {walletTotalHoldings === 0
                      ? "No token holdings were returned for this wallet."
                      : "No holdings match this search or risk filter."}
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table className="wallet-table">
                      <thead>
                        <tr>
                          <th>ASSET</th>
                          <th>BALANCE</th>
                          <th>PRICE</th>
                          <th>VALUE (USD)</th>
                          <th>24H CHANGE</th>
                          <th>LIQUIDITY</th>
                          <th>RISK SIGNAL</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredWalletHoldings.map((holding, index) => {
                          const change = numeric(holding.h24_price_change_percentage);
                          const risk = assessHoldingRisk(holding);
                          return (
                            <tr
                              key={`${holding.network ?? "solana"}-${holding.address}-${index}`}
                              className="holding-row-clickable"
                              tabIndex={0}
                              role="button"
                              aria-label={`View details for ${holding.name ?? holding.symbol ?? "token"}`}
                              onClick={() => openHoldingDetails(holding)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  openHoldingDetails(holding);
                                }
                              }}
                            >
                              <td>
                                <div className="asset-cell">
                                  <TokenAvatar
                                    src={holding.image_url}
                                    symbol={holding.symbol}
                                    name={holding.name}
                                    size={32}
                                  />
                                  <div>
                                    <div className="holding-asset-name">
                                      {holding.name || holding.symbol || "Unlabelled token"}
                                      {holding.symbol && <span>{holding.symbol}</span>}
                                    </div>
                                    <div className="pool-address">
                                      {holding.token_type === "native" ? "Native asset" : "SPL token"}
                                      {" · "}
                                      {holding.address.slice(0, 6)}…{holding.address.slice(-5)}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <div className="holding-balance">{holdingBalance(holding)}</div>
                                <div className="balance-usd-note">≈ {holdingMoney(holding.value_usd)} total value</div>
                              </td>
                              <td>{holdingMoney(holding.price_usd)}</td>
                              <td className="holding-value">{holdingMoney(holding.value_usd)}</td>
                              <td className={change !== null && change >= 0 ? "positive" : change !== null ? "negative" : "muted-value"}>
                                {change === null ? "—" : `${change > 0 ? "+" : ""}${change.toFixed(2)}%`}
                              </td>
                              <td>{holdingMoney(holding.total_reserve_in_usd)}</td>
                              <td>
                                <div className={`risk-badge ${risk.level.toLowerCase()}`}>
                                  {risk.level === "HIGH" ? "▲" : risk.level === "MEDIUM" ? "!" : risk.level === "UNKNOWN" ? "?" : "✓"}
                                  {" "}
                                  {risk.level === "HIGH" ? "High signal" : risk.level === "MEDIUM" ? "Caution" : risk.level === "UNKNOWN" ? "Unknown" : "No flag"}
                                </div>
                                {risk.level !== "LOW" && <div className="risk-reasons">{risk.reasons.join(" · ")}</div>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {walletTotalHoldings > 100 && (
                  <div className="wallet-pagination">
                    <span className="result-count">Page {walletHoldingsPage} · 100 holdings per page</span>
                    <div>
                      <button className="reset-filters" onClick={() => setWalletHoldingsPage((page) => Math.max(1, page - 1))} disabled={walletHoldingsPage <= 1}>
                        Previous
                      </button>
                      <button className="reset-filters" onClick={() => setWalletHoldingsPage((page) => page + 1)} disabled={walletHoldingsPage * 100 >= walletTotalHoldings}>
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        <div className="wallet-privacy-note">
          <strong>Read-only connection.</strong> The app sends only your public wallet address to CoinGecko to retrieve balances. It never requests your seed phrase, private key, wallet signature or transaction approval.
        </div>
        <div className="risk-disclaimer">
          <strong>Portfolio risk signals are informational only.</strong> Flags use token liquidity and 24-hour price movement returned by CoinGecko. They are not a smart-contract audit, honeypot test, or guarantee that a token is safe or unsafe.
        </div>
      </section>


        </>
      )}

      <footer><span>Solana Token Radar</span><span><a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a> · For research and information only, not financial advice.</span></footer>
      {selectedHolding && (
        <div className="pool-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeHoldingDetails();
        }}>
          <section className="pool-modal token-detail-modal" role="dialog" aria-modal="true" aria-label="Token details">
            <div className="pool-modal-header">
              <div className="pool-modal-title">
                <TokenAvatar
                  src={tokenDetail?.token?.attributes?.image_url as string | undefined ?? selectedHolding.image_url}
                  symbol={String(tokenDetail?.token?.attributes?.symbol ?? selectedHolding.symbol ?? "")}
                  name={String(tokenDetail?.token?.attributes?.name ?? selectedHolding.name ?? "")}
                  size={44}
                />
                <div>
                  <div className="eyebrow">SOLANA TOKEN DETAILS</div>
                  <h2>{String(tokenDetail?.token?.attributes?.name ?? selectedHolding.name ?? selectedHolding.symbol ?? "Unlabelled token")}</h2>
                  <p>{String(tokenDetail?.token?.attributes?.symbol ?? selectedHolding.symbol ?? "TOKEN")} · {selectedHolding.address.slice(0, 8)}…{selectedHolding.address.slice(-6)}</p>
                </div>
              </div>
              <button className="modal-close" onClick={closeHoldingDetails} aria-label="Close token details">×</button>
            </div>

            {tokenDetailLoading && !tokenDetail && <div className="empty">Loading token profile, top pools and OHLCV chart…</div>}
            {tokenDetailError && <div className="error-box"><b>Could not load token details</b><span>{tokenDetailError}</span></div>}

            {tokenDetail && (
              <>
                <div className="token-portfolio-position">
                  <div>
                    <span>YOUR WALLET BALANCE</span>
                    <strong>{holdingBalance(selectedHolding)} {selectedHolding.symbol ?? "tokens"}</strong>
                  </div>
                  <div>
                    <span>YOUR POSITION VALUE</span>
                    <strong>{holdingMoney(selectedHolding.value_usd)}</strong>
                  </div>
                  <div>
                    <span>PORTFOLIO RISK SIGNAL</span>
                    <strong className={`risk-text ${assessHoldingRisk(selectedHolding).level.toLowerCase()}`}>
                      {assessHoldingRisk(selectedHolding).level === "HIGH" ? "High signal" : assessHoldingRisk(selectedHolding).level === "MEDIUM" ? "Caution" : assessHoldingRisk(selectedHolding).level === "UNKNOWN" ? "Unknown" : "No flag"}
                    </strong>
                  </div>
                </div>

                <div className="pool-detail-metrics">
                  <article>
                    <span>PRICE (USD)</span>
                    <strong>{holdingMoney(String(tokenDetail.token?.attributes?.price_usd ?? selectedHolding.price_usd ?? ""))}</strong>
                  </article>
                  <article>
                    <span>24H VOLUME</span>
                    <strong>{money((tokenDetail.token?.attributes?.volume_usd as {h24?:string} | undefined)?.h24)}</strong>
                  </article>
                  <article>
                    <span>TOTAL LIQUIDITY</span>
                    <strong>{money(String(tokenDetail.token?.attributes?.total_reserve_in_usd ?? selectedHolding.total_reserve_in_usd ?? ""))}</strong>
                  </article>
                  <article>
                    <span>24H CHANGE</span>
                    <strong className={(numeric((tokenDetail.token?.attributes?.price_change_percentage as {h24?:string} | undefined)?.h24 ?? selectedHolding.h24_price_change_percentage) ?? 0) >= 0 ? "positive" : "negative"}>
                      {numeric((tokenDetail.token?.attributes?.price_change_percentage as {h24?:string} | undefined)?.h24 ?? selectedHolding.h24_price_change_percentage) === null
                        ? "—"
                        : `${Number((tokenDetail.token?.attributes?.price_change_percentage as {h24?:string} | undefined)?.h24 ?? selectedHolding.h24_price_change_percentage) > 0 ? "+" : ""}${Number((tokenDetail.token?.attributes?.price_change_percentage as {h24?:string} | undefined)?.h24 ?? selectedHolding.h24_price_change_percentage).toFixed(2)}%`}
                    </strong>
                  </article>
                  <article>
                    <span>MARKET CAP</span>
                    <strong>{money(String(tokenDetail.token?.attributes?.market_cap_usd ?? ""))}</strong>
                  </article>
                  <article>
                    <span>FDV</span>
                    <strong>{money(String(tokenDetail.token?.attributes?.fdv_usd ?? ""))}</strong>
                  </article>
                </div>

                {tokenDetail.tokenError && (
                  <div className="token-inline-note">{tokenDetail.tokenError} Some information below is shown using the wallet balance response.</div>
                )}

                <div className="pool-chart-card">
                  <div className="pool-chart-heading">
                    <div><div className="eyebrow">TOKEN PRICE HISTORY · USD</div><h3>{tokenChartPeriod} price chart</h3></div>
                    <div className="chart-periods">
                      {["24H", "7D", "30D"].map((period) => (
                        <button key={period} className={tokenChartPeriod === period ? "active" : ""} onClick={() => setTokenChartPeriod(period)}>{period}</button>
                      ))}
                    </div>
                  </div>
                  {tokenDetailLoading && <div className="chart-loading">Updating token chart…</div>}
                  {!tokenDetailLoading && (tokenDetail.chart?.length ?? 0) >= 2 && (
                    <PoolPriceChart candles={tokenDetail.chart ?? []} />
                  )}
                  {!tokenDetailLoading && (tokenDetail.chart?.length ?? 0) < 2 && (
                    <div className="chart-empty">{tokenDetail.chartError ?? "Not enough token price history to draw a chart yet."}</div>
                  )}
                  <div className="chart-source">Chart data: CoinGecko Onchain Token OHLCV · USD · {tokenDetail.chart?.length ?? 0} data points</div>
                </div>

                <div className="token-pools-section">
                  <div className="pool-chart-heading">
                    <div><div className="eyebrow">MARKETS</div><h3>Top Solana trading pools</h3></div>
                    <span className="result-count">{tokenDetail.pools?.length ?? 0} pools</span>
                  </div>
                  {tokenDetail.poolsError && <div className="token-inline-note">{tokenDetail.poolsError}</div>}
                  {(tokenDetail.pools?.length ?? 0) === 0 ? (
                    <div className="chart-empty">CoinGecko has not returned a trading pool for this token.</div>
                  ) : (
                    <div className="token-pools-list">
                      {tokenDetail.pools?.slice(0, 6).map((pool, index) => (
                        <button key={pool.id ?? index} className="token-pool-row" onClick={() => openTokenPool(pool)}>
                          <div className="token-pool-pair">
                            <div className="token-pair-icons">
                              <TokenAvatar src={pool.base_token_image_url} symbol={pool.base_token_symbol} size={25}/>
                              <TokenAvatar src={pool.quote_token_image_url} symbol={pool.quote_token_symbol} size={21}/>
                            </div>
                            <div>
                              <strong>{pool.attributes.name ?? "Solana pool"}</strong>
                              <small>{pool.dex_name ?? "DEX"} · {pool.attributes.address ? `${pool.attributes.address.slice(0,7)}…${pool.attributes.address.slice(-5)}` : "Pool address unavailable"}</small>
                            </div>
                          </div>
                          <div className="token-pool-stats">
                            <span>VOL {money(pool.attributes.volume_usd?.h24)}</span>
                            <span>LIQ {money(pool.attributes.reserve_in_usd)}</span>
                          </div>
                          <span className="token-pool-open">View pool ↗</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
            <div className="pool-modal-footer">Token data powered by CoinGecko · Wallet position is read-only. Market metrics are informational and may be incomplete for unindexed tokens.</div>
          </section>
        </div>
      )}
      {selectedPool && (
        <div className="pool-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closePoolDetails();
        }}>
          <section className="pool-modal" role="dialog" aria-modal="true" aria-label="Pool details">
            <div className="pool-modal-header">
              <div className="pool-modal-title">
                <div className="token-pair-icons modal-token-icons">
                  <TokenAvatar src={poolDetail?.data?.base_token_image_url ?? selectedPool.base_token_image_url} symbol={poolDetail?.data?.base_token_symbol ?? selectedPool.base_token_symbol} size={36} />
                  <TokenAvatar src={poolDetail?.data?.quote_token_image_url ?? selectedPool.quote_token_image_url} symbol={poolDetail?.data?.quote_token_symbol ?? selectedPool.quote_token_symbol} size={30} />
                </div>
                <div>
                  <div className="eyebrow">SOLANA POOL DETAILS</div>
                  <h2>{poolDetail?.data?.attributes.name ?? selectedPool.attributes.name ?? "Solana pool"}</h2>
                  <p>{poolDetail?.data?.dex_name ?? selectedPool.dex_name ?? "DEX pool"} · {selectedPool.attributes.address?.slice(0, 8)}…{selectedPool.attributes.address?.slice(-6)}</p>
                </div>
              </div>
              <div className="pool-modal-actions">
                <button type="button" className={"lifecycle-track-button" + (selectedPoolTracked ? " active" : "")} onClick={() => void togglePoolLifecycleTracking()} disabled={poolTrackingBusy || !selectedPool.attributes.address}>
                  {poolTrackingBusy ? "Saving snapshot…" : selectedPoolTracked ? "✓ Tracking pool" : "＋ Track lifecycle"}
                </button>
                <button className="modal-close" onClick={closePoolDetails} aria-label="Close pool details">×</button>
              </div>
            </div>

            {poolDetailLoading && !poolDetail && <div className="empty">Loading live pool details and OHLCV chart…</div>}
            {poolDetailError && <div className="error-box"><b>Could not load pool details</b><span>{poolDetailError}</span></div>}

            {poolDetail?.data && (
              <>
                <div className="pool-detail-metrics">
                  <article><span>BASE TOKEN PRICE</span><strong>{price(String(poolDetail.data.attributes.base_token_price_usd ?? ""))}</strong></article>
                  <article><span>24H VOLUME</span><strong>{money(poolDetail.data.attributes.volume_usd?.h24 as string | undefined)}</strong></article>
                  <article><span>LIQUIDITY</span><strong>{money(poolDetail.data.attributes.reserve_in_usd as string | undefined)}</strong></article>
                  <article><span>24H CHANGE</span><strong className={(numeric(poolDetail.data.attributes.price_change_percentage?.h24 as string | undefined) ?? 0) >= 0 ? "positive" : "negative"}>{numeric(poolDetail.data.attributes.price_change_percentage?.h24 as string | undefined) === null ? "—" : `${Number(poolDetail.data.attributes.price_change_percentage?.h24) > 0 ? "+" : ""}${Number(poolDetail.data.attributes.price_change_percentage?.h24).toFixed(2)}%`}</strong></article>
                </div>

                <div className="pool-chart-card">
                  <div className="pool-chart-heading">
                    <div><div className="eyebrow">PRICE HISTORY · USD</div><h3>{chartPeriod} price chart</h3></div>
                    <div className="chart-periods">
                      {["24H", "7D", "30D"].map((period) => (
                        <button key={period} className={chartPeriod === period ? "active" : ""} onClick={() => setChartPeriod(period)}>{period}</button>
                      ))}
                    </div>
                  </div>
                  {poolDetailLoading && <div className="chart-loading">Updating chart…</div>}
                  {!poolDetailLoading && (poolDetail.chart?.length ?? 0) >= 2 && (
                    <PoolPriceChart candles={poolDetail.chart ?? []} />
                  )}
                  {!poolDetailLoading && (poolDetail.chart?.length ?? 0) < 2 && (
                    <div className="chart-empty">{poolDetail.chartError ?? "Not enough historical trades to draw a chart for this pool yet."}</div>
                  )}
                  <div className="chart-source">Chart data: CoinGecko Onchain OHLCV · USD · {poolDetail.chart?.length ?? 0} data points</div>
                </div>

                {selectedPoolTracked ? (
                  <PoolLifecycleChart snapshots={poolHistory} loading={poolHistoryLoading} error={poolHistoryError} />
                ) : (
                  <div className="lifecycle-not-tracked"><strong>Track this pool over time</strong><span>Save real liquidity, reported 24H volume and token-price observations every 15 minutes while the New Pools workspace remains open.</span></div>
                )}
                {poolTrackingMessage && <div className="lifecycle-message" role="status">{poolTrackingMessage}</div>}

                <div className="pool-detail-lower">
                  <div className="pool-detail-info">
                    <h3>Pool information</h3>
                    <div><span>Pool address</span><strong>{String(poolDetail.data.attributes.address ?? selectedPool.attributes.address ?? "—")}</strong></div>
                    <div><span>Created</span><strong>{poolDetail.data.attributes.pool_created_at ? new Date(String(poolDetail.data.attributes.pool_created_at)).toLocaleString() : "—"}</strong></div>
                    <div><span>Pool fee</span><strong>{poolDetail.data.attributes.pool_fee_percentage !== undefined ? `${poolDetail.data.attributes.pool_fee_percentage}%` : "—"}</strong></div>
                    <div><span>DEX</span><strong>{poolDetail.data.dex_name ?? selectedPool.dex_name ?? "—"}</strong></div>
                  </div>
                  <div className="pool-detail-info">
                    <h3>24H trading activity</h3>
                    <div><span>Buys</span><strong>{String((poolDetail.data.attributes.transactions as {h24?:{buys?:number}} | undefined)?.h24?.buys ?? "—")}</strong></div>
                    <div><span>Sells</span><strong>{String((poolDetail.data.attributes.transactions as {h24?:{sells?:number}} | undefined)?.h24?.sells ?? "—")}</strong></div>
                    <div><span>Buy volume</span><strong>{money((poolDetail.data.attributes.buy_volume_usd as {h24?:string} | undefined)?.h24)}</strong></div>
                    <div><span>Sell volume</span><strong>{money((poolDetail.data.attributes.sell_volume_usd as {h24?:string} | undefined)?.h24)}</strong></div>
                  </div>
                </div>
              </>
            )}
            <div className="pool-modal-footer">Market data powered by CoinGecko · On-chain market metrics are informational and can change quickly.</div>
          </section>
        </div>
      )}
    </main>
  );
}
