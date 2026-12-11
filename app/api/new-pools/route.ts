import { NextResponse } from "next/server";

export const revalidate = 30;

type TokenMetadata = {
  image_url?: string | null;
  name?: string | null;
  symbol?: string | null;
};

type IncludedResource = {
  id?: string;
  type?: string;
  attributes?: TokenMetadata & { name?: string | null };
};

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const rawPage = requestUrl.searchParams.get("page") ?? "1";
  const requestedPage = Number(rawPage);
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1 || requestedPage > 1000) {
    return NextResponse.json({ error: "Page must be a positive integer." }, { status: 400 });
  }

  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Missing COINGECKO_API_KEY. Add it to .env.local and restart the app." },
      { status: 500 }
    );
  }

  const page = requestedPage;
  const url = new URL("https://pro-api.coingecko.com/api/v3/onchain/networks/solana/new_pools");
  url.searchParams.set("page", String(page));
  url.searchParams.set("include", "base_token,quote_token,dex");

  try {
    const response = await fetch(url.toString(), {
      headers: {
        accept: "application/json",
        "x-cg-pro-api-key": apiKey,
      },
      next: { revalidate: 30 },
    });

    if (!response.ok) {
      const detail = await response.text();
      return NextResponse.json(
        { error: `CoinGecko returned ${response.status}.`, detail: detail.slice(0, 500) },
        { status: response.status }
      );
    }

    const payload = await response.json();
    const included: IncludedResource[] = Array.isArray(payload?.included) ? payload.included : [];
    const tokenById = new Map<string, TokenMetadata>();
    const dexNameById = new Map<string, string>();

    for (const resource of included) {
      if (!resource.id) continue;

      if (resource.type === "dex" && resource.attributes?.name) {
        dexNameById.set(resource.id, resource.attributes.name);
      }

      if (resource.type === "token") {
        tokenById.set(resource.id, {
          image_url: resource.attributes?.image_url ?? null,
          name: resource.attributes?.name ?? null,
          symbol: resource.attributes?.symbol ?? null,
        });
      }
    }

    const data = Array.isArray(payload?.data)
      ? payload.data.map((pool: {
          id: string;
          relationships?: {
            base_token?: { data?: { id?: string } };
            quote_token?: { data?: { id?: string } };
            dex?: { data?: { id?: string } };
          };
          attributes?: Record<string, unknown>;
        }) => {
          const baseId = pool.relationships?.base_token?.data?.id;
          const quoteId = pool.relationships?.quote_token?.data?.id;
          const dexId = pool.relationships?.dex?.data?.id;
          const baseToken = baseId ? tokenById.get(baseId) : undefined;
          const quoteToken = quoteId ? tokenById.get(quoteId) : undefined;

          return {
            ...pool,
            dex_name: dexId ? dexNameById.get(dexId) ?? null : null,
            base_token_image_url: baseToken?.image_url ?? null,
            quote_token_image_url: quoteToken?.image_url ?? null,
            base_token_name: baseToken?.name ?? null,
            base_token_symbol: baseToken?.symbol ?? null,
            quote_token_name: quoteToken?.name ?? null,
            quote_token_symbol: quoteToken?.symbol ?? null,
          };
        })
      : [];

    return NextResponse.json(
      { ...payload, data, current_page: page, pools_per_page: 20, lookback_hours: 48 },
      { headers: { "Cache-Control": "s-maxage=30, stale-while-revalidate=60" } }
    );
  } catch {
    return NextResponse.json({ error: "Could not reach CoinGecko API." }, { status: 502 });
  }
}
