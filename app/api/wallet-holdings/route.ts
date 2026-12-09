import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Server is missing COINGECKO_API_KEY." }, { status: 500 });
  }

  const address = request.nextUrl.searchParams.get("address") ?? "";
  const page = Math.max(1, Math.min(1000, Number(request.nextUrl.searchParams.get("page") ?? "1")));

  let walletAddress: string;
  try {
    walletAddress = new PublicKey(address).toBase58();
  } catch {
    return NextResponse.json({ error: "A valid Solana wallet address is required." }, { status: 400 });
  }

  const url = new URL(
    `https://pro-api.coingecko.com/api/v3/onchain/wallets/${encodeURIComponent(walletAddress)}/balances`
  );
  url.searchParams.set("networks", "solana");
  url.searchParams.set("sort", "value_usd_desc");
  url.searchParams.set("page", String(page));
  url.searchParams.set("per_page", "100");

  try {
    const response = await fetch(url.toString(), {
      headers: {
        accept: "application/json",
        "x-cg-pro-api-key": apiKey,
      },
      cache: "no-store",
    });

    if (!response.ok) {
      const detail = await response.text();
      const message =
        response.status === 401 || response.status === 403
          ? "CoinGecko wallet data is not available for this API key or plan."
          : response.status === 429
            ? "CoinGecko rate limit reached. Please try again shortly."
            : `CoinGecko wallet lookup returned HTTP ${response.status}.`;
      return NextResponse.json(
        { error: message, detail: detail.slice(0, 350) },
        { status: response.status, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const payload = await response.json();
    const attributes = payload?.data?.attributes;
    if (!attributes || !Array.isArray(attributes.balances)) {
      return NextResponse.json(
        { error: "CoinGecko returned an unexpected wallet balances response." },
        { status: 502, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    return NextResponse.json(
      {
        data: {
          wallet_address: attributes.wallet_address ?? walletAddress,
          total_value_usd: attributes.total_value_usd ?? null,
          total_holdings: attributes.total_holdings ?? attributes.balances.length,
          networks: attributes.networks ?? [],
          balances: attributes.balances,
        },
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Could not reach CoinGecko wallet data service." },
      { status: 502, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
