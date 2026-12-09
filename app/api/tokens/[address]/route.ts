import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type Resource = {
  id?: string;
  type?: string;
  attributes?: Record<string, unknown>;
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
};

const NATIVE_SOL_ADDRESS = "11111111111111111111111111111111";
const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";

function enrichTopPools(pools: Resource[], included: Resource[]) {
  const tokens = new Map<string, Record<string, unknown>>();
  const dexes = new Map<string, string>();

  for (const resource of included) {
    if (resource.type === "token" && resource.id && resource.attributes) {
      tokens.set(resource.id, resource.attributes);
    }
    if (resource.type === "dex" && resource.id) {
      dexes.set(resource.id, String(resource.attributes?.name ?? resource.id));
    }
  }

  return pools.map((pool) => {
    const baseId = pool.relationships?.base_token?.data?.id;
    const quoteId = pool.relationships?.quote_token?.data?.id;
    const dexId = pool.relationships?.dex?.data?.id;
    const base = baseId ? tokens.get(baseId) : undefined;
    const quote = quoteId ? tokens.get(quoteId) : undefined;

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
      dex_name: dexId ? dexes.get(dexId) ?? dexId : null,
    };
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ address: string }> }
) {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Server is missing COINGECKO_API_KEY." }, { status: 500 });
  }

  const { address: suppliedAddress } = await context.params;
  if (!/^[1-9A-HJ-NP-Za-km-z]{25,50}$/.test(suppliedAddress)) {
    return NextResponse.json({ error: "Invalid Solana token mint address." }, { status: 400 });
  }
  const address = suppliedAddress === NATIVE_SOL_ADDRESS ? WRAPPED_SOL_MINT : suppliedAddress;

  const timeframe = request.nextUrl.searchParams.get("timeframe") ?? "minute";
  const aggregate = request.nextUrl.searchParams.get("aggregate") ?? "15";
  const limit = Math.max(10, Math.min(200, Number(request.nextUrl.searchParams.get("limit") ?? "96")));

  const timeframeConfig: Record<string, string[]> = {
    minute: ["1", "5", "15"],
    hour: ["1", "4", "12"],
    day: ["1"],
  };
  if (!timeframeConfig[timeframe]?.includes(aggregate)) {
    return NextResponse.json({ error: "Unsupported chart timeframe or aggregate." }, { status: 400 });
  }

  const headers = { accept: "application/json", "x-cg-pro-api-key": apiKey };
  const tokenUrl = new URL(
    `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${encodeURIComponent(address)}`
  );
  const poolsUrl = new URL(
    `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${encodeURIComponent(address)}/pools`
  );
  poolsUrl.searchParams.set("include", "base_token,quote_token,dex");
  poolsUrl.searchParams.set("page", "1");

  const chartUrl = new URL(
    `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${encodeURIComponent(address)}/ohlcv/${timeframe}`
  );
  chartUrl.searchParams.set("aggregate", aggregate);
  chartUrl.searchParams.set("limit", String(limit));
  chartUrl.searchParams.set("currency", "usd");

  try {
    const [tokenResponse, poolsResponse, chartResponse] = await Promise.all([
      fetch(tokenUrl.toString(), { headers, cache: "no-store" }),
      fetch(poolsUrl.toString(), { headers, cache: "no-store" }),
      fetch(chartUrl.toString(), { headers, cache: "no-store" }),
    ]);

    let token: Resource | null = null;
    let tokenError: string | null = null;
    if (tokenResponse.ok) {
      const tokenPayload = await tokenResponse.json();
      token = tokenPayload?.data ?? null;
    } else {
      const detail = await tokenResponse.text();
      tokenError = tokenResponse.status === 404
        ? "CoinGecko has no indexed token profile for this mint address."
        : `CoinGecko token lookup returned HTTP ${tokenResponse.status}: ${detail.slice(0, 180)}`;
    }

    let topPools: ReturnType<typeof enrichTopPools> = [];
    let poolsError: string | null = null;
    if (poolsResponse.ok) {
      const poolsPayload = await poolsResponse.json();
      topPools = enrichTopPools(
        Array.isArray(poolsPayload?.data) ? poolsPayload.data : [],
        Array.isArray(poolsPayload?.included) ? poolsPayload.included : []
      );
    } else {
      const detail = await poolsResponse.text();
      poolsError = `CoinGecko top pools returned HTTP ${poolsResponse.status}: ${detail.slice(0, 180)}`;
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
        ? "No token OHLCV history is available for this asset yet."
        : `CoinGecko token chart returned HTTP ${chartResponse.status}: ${detail.slice(0, 180)}`;
    }

    if (!token && topPools.length === 0) {
      return NextResponse.json(
        { error: tokenError ?? poolsError ?? "No token information is available for this mint." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      token,
      tokenError,
      pools: topPools,
      poolsError,
      chart,
      chartError,
      address,
      timeframe,
      aggregate,
    }, {
      headers: { "Cache-Control": "private, max-age=30, stale-while-revalidate=60" },
    });
  } catch {
    return NextResponse.json({ error: "Could not reach CoinGecko token detail service." }, { status: 502 });
  }
}
