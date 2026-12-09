import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type TokenResource = {
  id?: string;
  type?: string;
  attributes?: {
    address?: string;
    name?: string | null;
    symbol?: string | null;
    image_url?: string | null;
  };
};

function enrichPool(pool: {
  id?: string;
  attributes?: Record<string, unknown>;
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}, included: TokenResource[]) {
  const tokenMap = new Map<string, TokenResource["attributes"]>();
  const dexMap = new Map<string, string>();
  for (const resource of included) {
    if (resource.type === "token" && resource.id) tokenMap.set(resource.id, resource.attributes);
    if (resource.type === "dex" && resource.id) dexMap.set(resource.id, resource.attributes?.name ?? resource.id);
  }

  const baseId = pool.relationships?.base_token?.data?.id;
  const quoteId = pool.relationships?.quote_token?.data?.id;
  const dexId = pool.relationships?.dex?.data?.id;
  const base = baseId ? tokenMap.get(baseId) : undefined;
  const quote = quoteId ? tokenMap.get(quoteId) : undefined;

  return {
    ...pool,
    base_token_image_url: base?.image_url ?? null,
    base_token_name: base?.name ?? null,
    base_token_symbol: base?.symbol ?? null,
    base_token_address: base?.address ?? null,
    quote_token_image_url: quote?.image_url ?? null,
    quote_token_name: quote?.name ?? null,
    quote_token_symbol: quote?.symbol ?? null,
    quote_token_address: quote?.address ?? null,
    dex_name: dexId ? dexMap.get(dexId) ?? dexId : null,
  };
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ address: string }> }
) {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Server is missing COINGECKO_API_KEY." }, { status: 500 });
  }

  const { address } = await context.params;
  if (!/^[1-9A-HJ-NP-Za-km-z]{25,50}$/.test(address)) {
    return NextResponse.json({ error: "Invalid Solana pool address." }, { status: 400 });
  }

  const timeframe = request.nextUrl.searchParams.get("timeframe") ?? "hour";
  const aggregate = request.nextUrl.searchParams.get("aggregate") ?? "1";
  const limit = Math.max(10, Math.min(200, Number(request.nextUrl.searchParams.get("limit") ?? "72")));

  const timeframeConfig: Record<string, string[]> = {
    minute: ["1", "5", "15"],
    hour: ["1", "4", "12"],
    day: ["1"],
  };
  if (!timeframeConfig[timeframe]?.includes(aggregate)) {
    return NextResponse.json({ error: "Unsupported chart timeframe or aggregate." }, { status: 400 });
  }

  const headers = { accept: "application/json", "x-cg-pro-api-key": apiKey };
  const poolUrl = new URL(
    `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/${encodeURIComponent(address)}`
  );
  poolUrl.searchParams.set("include", "base_token,quote_token,dex");

  const chartUrl = new URL(
    `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/${encodeURIComponent(address)}/ohlcv/${timeframe}`
  );
  chartUrl.searchParams.set("aggregate", aggregate);
  chartUrl.searchParams.set("limit", String(limit));
  chartUrl.searchParams.set("currency", "usd");

  try {
    const [poolResponse, chartResponse] = await Promise.all([
      fetch(poolUrl.toString(), { headers, cache: "no-store" }),
      fetch(chartUrl.toString(), { headers, cache: "no-store" }),
    ]);

    if (!poolResponse.ok) {
      const detail = await poolResponse.text();
      return NextResponse.json(
        { error: `CoinGecko pool lookup returned HTTP ${poolResponse.status}.`, detail: detail.slice(0, 300) },
        { status: poolResponse.status }
      );
    }

    const poolPayload = await poolResponse.json();
    const poolData = poolPayload?.data;
    if (!poolData?.attributes) {
      return NextResponse.json({ error: "CoinGecko did not return pool details." }, { status: 502 });
    }

    let chart: number[][] = [];
    let chartError: string | null = null;
    if (chartResponse.ok) {
      const chartPayload = await chartResponse.json();
      const raw = chartPayload?.data?.attributes?.ohlcv_list;
      if (Array.isArray(raw)) {
        chart = raw
          .filter((row: unknown) => Array.isArray(row) && row.length >= 6)
          .map((row: unknown[]) => row.map(Number))
          .filter((row: number[]) => row.every(Number.isFinite))
          .sort((a: number[], b: number[]) => a[0] - b[0]);
      }
    } else {
      const detail = await chartResponse.text();
      chartError = chartResponse.status === 404
        ? "No chart history is available for this pool yet."
        : `CoinGecko chart data returned HTTP ${chartResponse.status}: ${detail.slice(0, 180)}`;
    }

    return NextResponse.json({
      data: enrichPool(poolData, Array.isArray(poolPayload.included) ? poolPayload.included : []),
      chart,
      chartError,
      timeframe,
      aggregate,
      meta: poolPayload.meta ?? null,
    }, {
      headers: { "Cache-Control": "private, max-age=30, stale-while-revalidate=60" },
    });
  } catch {
    return NextResponse.json({ error: "Could not reach CoinGecko pool detail service." }, { status: 502 });
  }
}
