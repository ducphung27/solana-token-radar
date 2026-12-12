"use client";

import { useMemo, useState } from "react";

export type PoolHistorySnapshot = {
  address: string;
  pool_name: string;
  dex_name: string | null;
  recorded_at: string;
  pool_created_at: string | null;
  price_usd: number | null;
  liquidity_usd: number | null;
  volume_24h_usd: number | null;
  price_change_24h: number | null;
};

type MetricKey = "liquidity_usd" | "volume_24h_usd" | "price_usd";

const metrics: { key: MetricKey; label: string }[] = [
  { key: "liquidity_usd", label: "Liquidity" },
  { key: "volume_24h_usd", label: "24H volume" },
  { key: "price_usd", label: "Token price" },
];

function compactMoney(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "—";
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(value < 0.01 ? 6 : 2)}`;
}

function percent(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function formatValue(value: number | null, key: MetricKey) {
  if (key === "price_usd" && value !== null) {
    return value < 0.01 ? `$${value.toPrecision(4)}` : `$${value.toLocaleString("en-US", { maximumFractionDigits: 5 })}`;
  }
  return compactMoney(value);
}

export default function PoolLifecycleChart({
  snapshots,
  loading,
  error,
}: {
  snapshots: PoolHistorySnapshot[];
  loading: boolean;
  error: string;
}) {
  const [metric, setMetric] = useState<MetricKey>("liquidity_usd");
  const values = useMemo(
    () => snapshots.map((snapshot) => ({ snapshot, value: snapshot[metric] })).filter(
      (point): point is { snapshot: PoolHistorySnapshot; value: number } => point.value !== null && Number.isFinite(point.value)
    ),
    [snapshots, metric]
  );

  const first = values[0]?.value ?? null;
  const latest = values[values.length - 1]?.value ?? null;
  const change = first !== null && latest !== null && first !== 0 ? ((latest - first) / Math.abs(first)) * 100 : null;
  const min = values.length ? Math.min(...values.map((point) => point.value)) : 0;
  const max = values.length ? Math.max(...values.map((point) => point.value)) : 0;
  const range = max - min || Math.max(Math.abs(max) * 0.01, 1e-12);
  const width = 900;
  const height = 220;
  const padX = 18;
  const padY = 22;
  const coords = values.map((point, index) => ({
    x: padX + (index / Math.max(1, values.length - 1)) * (width - padX * 2),
    y: height - padY - ((point.value - min) / range) * (height - padY * 2),
  }));
  const linePath = coords.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" ");
  const canCompare = values.length >= 2 && first !== null && first !== 0 && latest !== null;

  return (
    <section className="lifecycle-card">
      <div className="lifecycle-heading">
        <div>
          <div className="eyebrow">OBSERVED POOL HISTORY</div>
          <h3>Pool Lifecycle Tracker</h3>
          <p>Snapshots captured every 15 minutes while the New Pools workspace is open.</p>
        </div>
        <div className="lifecycle-snapshot-count">{snapshots.length} snapshots</div>
      </div>

      <div className="lifecycle-metric-tabs" role="group" aria-label="Pool history metric">
        {metrics.map((item) => (
          <button key={item.key} type="button" className={metric === item.key ? "active" : ""} onClick={() => setMetric(item.key)}>
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="lifecycle-empty">Loading recorded pool snapshots…</div>
      ) : error ? (
        <div className="lifecycle-empty lifecycle-error">{error}</div>
      ) : snapshots.length === 0 ? (
        <div className="lifecycle-empty">No snapshots recorded yet. The first observation will appear here after tracking starts.</div>
      ) : (
        <>
          <div className="lifecycle-stats">
            <div><span>FIRST OBSERVED</span><strong>{formatValue(first, metric)}</strong></div>
            <div><span>LATEST OBSERVED</span><strong>{formatValue(latest, metric)}</strong></div>
            <div><span>CHANGE SINCE FIRST</span><strong className={change === null ? "" : change >= 0 ? "positive" : "negative"}>{canCompare ? percent(change) : "Building history"}</strong></div>
          </div>

          {values.length >= 2 ? (
            <div className="lifecycle-chart">
              <div className="chart-range-labels"><span>Low {formatValue(min, metric)}</span><span>High {formatValue(max, metric)}</span></div>
              <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${metrics.find((item) => item.key === metric)?.label} history chart`}>
                {[0.25, 0.5, 0.75].map((fraction) => (
                  <line key={fraction} x1="0" x2={width} y1={padY + fraction * (height - padY * 2)} y2={padY + fraction * (height - padY * 2)} stroke="#293647" strokeDasharray="4 7" />
                ))}
                <path d={linePath} fill="none" stroke="#83d6a4" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                {coords.length > 0 && <circle cx={coords[coords.length - 1].x} cy={coords[coords.length - 1].y} r="5" fill="#83d6a4" stroke="#0e151f" strokeWidth="3" />}
              </svg>
              <div className="chart-range-labels">
                <span>{new Date(values[0].snapshot.recorded_at).toLocaleString()}</span>
                <span>{new Date(values[values.length - 1].snapshot.recorded_at).toLocaleString()}</span>
              </div>
            </div>
          ) : (
            <div className="lifecycle-empty">First observation saved. A trend line will appear after the next 15-minute snapshot.</div>
          )}
        </>
      )}

      <div className="lifecycle-footnote">
        Historical observations begin when tracking is enabled. They are not reconstructed from earlier market data. 24H volume is a rolling API metric, not interval trading flow.
      </div>
    </section>
  );
}
