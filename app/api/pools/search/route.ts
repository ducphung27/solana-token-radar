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

export async function GET(request: NextRequest) {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Server is missing COINGECKO_API_KEY." }, { status: 500 });
  }

  const query = (request.nextUrl.searchParams.get("query") ?? "").trim();
  if (!query) return NextResponse.json({ data: [] });
  if (query.length > 120) {
    return NextResponse.json({ error: "Search query is too long." }, { status: 400 });
  }

  const url = new URL("https://pro-api.coingecko.com/api/v3/onchain/search/pools");
  url.searchParams.set("query", query);
  url.searchParams.set("network", "solana");
  url.searchParams.set("include", "base_token,quote_token,dex");
  url.searchParams.set("page", "1");

  try {
    const response = await fetch(url.toString(), {
      headers: { accept: "application/json", "x-cg-pro-api-key": apiKey },
      cache: "no-store",
    });

    if (!response.ok) {
      const detail = await response.text();
      return NextResponse.json(
        { error: response.status === 429 ? "CoinGecko search rate limit reached. Try again shortly." : `CoinGecko search returned HTTP ${response.status}.`, detail: detail.slice(0, 300) },
        { status: response.status }
      );
    }

    const payload = await response.json();
    const included: TokenResource[] = Array.isArray(payload?.included) ? payload.included : [];
    const tokens = new Map<string, TokenResource["attributes"]>();
    const dexes = new Map<string, string>();

    for (const resource of included) {
      if (resource.id && resource.type === "token") tokens.set(resource.id, resource.attributes);
      if (resource.id && resource.type === "dex") dexes.set(resource.id, resource.attributes?.name ?? resource.id);
    }

    const data = (Array.isArray(payload?.data) ? payload.data : []).map((pool: {
      id: string;
      attributes?: Record<string, unknown>;
      relationships?: {
        base_token?: { data?: { id?: string } };
        quote_token?: { data?: { id?: string } };
        dex?: { data?: { id?: string } };
      };
    }) => {
      const baseId = pool.relationships?.base_token?.data?.id;
      const quoteId = pool.relationships?.quote_token?.data?.id;
      const dexId = pool.relationships?.dex?.data?.id;
      const base = baseId ? tokens.get(baseId) : undefined;
      const quote = quoteId ? tokens.get(quoteId) : undefined;
      return {
        ...pool,
        base_token_image_url: base?.image_url ?? null,
        quote_token_image_url: quote?.image_url ?? null,
        base_token_name: base?.name ?? null,
        base_token_symbol: base?.symbol ?? null,
        base_token_address: base?.address ?? null,
        quote_token_name: quote?.name ?? null,
        quote_token_symbol: quote?.symbol ?? null,
        quote_token_address: quote?.address ?? null,
        dex_name: dexId ? dexes.get(dexId) ?? dexId : null,
      };
    });

    return NextResponse.json({ data }, {
      headers: { "Cache-Control": "private, max-age=15, stale-while-revalidate=30" },
    });
  } catch {
    return NextResponse.json({ error: "Could not reach CoinGecko search service." }, { status: 502 });
  }
}
