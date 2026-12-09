import { NextResponse } from "next/server";

export const revalidate = 60;

export async function GET() {
  const apiKey = process.env.COINGECKO_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: "Missing COINGECKO_API_KEY. Add it to .env.local and restart the app." },
      { status: 500 }
    );
  }

  const url = new URL("https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools");
  url.searchParams.set("page", "1");
  url.searchParams.set("include", "base_token,quote_token,dex");

  try {
    const response = await fetch(url.toString(), {
      headers: {
        accept: "application/json",
        "x-cg-pro-api-key": apiKey,
      },
      next: { revalidate: 60 },
    });

    if (!response.ok) {
      const detail = await response.text();
      return NextResponse.json(
        { error: `CoinGecko returned ${response.status}.`, detail: detail.slice(0, 500) },
        { status: response.status }
      );
    }

    const payload = await response.json();
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "s-maxage=60, stale-while-revalidate=120" },
    });
  } catch {
    return NextResponse.json({ error: "Could not reach CoinGecko API." }, { status: 502 });
  }
}
