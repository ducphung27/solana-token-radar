import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";

export const dynamic = "force-dynamic";

type BalanceItem = {
  address?: string;
  name?: string | null;
  symbol?: string | null;
  image_url?: string | null;
  [key: string]: unknown;
};

type TokenInfoResource = {
  id?: string;
  attributes?: {
    address?: string;
    name?: string | null;
    symbol?: string | null;
    image_url?: string | null;
  };
};

const NATIVE_SOL_ADDRESS = "11111111111111111111111111111111";
const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";

async function loadTokenImages(addresses: string[], apiKey: string) {
  const metadataByAddress = new Map<string, { image_url?: string | null; name?: string | null; symbol?: string | null }>();

  // Native SOL uses the system-program address in wallet balance responses.
  // Query the canonical wrapped-SOL mint to obtain the same asset's token image.
  const requestedAddresses = [...new Set(
    addresses
      .filter(Boolean)
      .map((address) => address === NATIVE_SOL_ADDRESS ? WRAPPED_SOL_MINT : address)
  )];

  // CoinGecko's bulk token-data endpoint accepts comma-separated mint addresses
  // and returns attributes.image_url directly (without an /info suffix).
  for (let index = 0; index < requestedAddresses.length; index += 30) {
    const batch = requestedAddresses.slice(index, index + 30);
    try {
      const infoUrl = new URL(
        `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/multi/${batch.map(encodeURIComponent).join(",")}`
      );
      const response = await fetch(infoUrl.toString(), {
        headers: { accept: "application/json", "x-cg-pro-api-key": apiKey },
        cache: "no-store",
      });
      if (!response.ok) continue;

      const payload = await response.json();
      const resources: TokenInfoResource[] = Array.isArray(payload?.data)
        ? payload.data
        : payload?.data
          ? [payload.data]
          : [];

      for (const resource of resources) {
        const address = resource.attributes?.address ??
          (resource.id?.startsWith("solana_") ? resource.id.slice("solana_".length) : resource.id);
        if (!address) continue;
        metadataByAddress.set(address.toLowerCase(), {
          image_url: resource.attributes?.image_url ?? null,
          name: resource.attributes?.name ?? null,
          symbol: resource.attributes?.symbol ?? null,
        });
      }
    } catch {
      // Token icons are an enhancement only; one metadata failure must not hide balances.
    }
  }

  return metadataByAddress;
}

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

    const balances: BalanceItem[] = attributes.balances;
    const imageMetadata = await loadTokenImages(
      balances.map((balance) => balance.address ?? ""),
      apiKey
    );
    const balancesWithImages = balances.map((balance) => {
      const lookupAddress =
        balance.token_type === "native" || balance.address === NATIVE_SOL_ADDRESS
          ? WRAPPED_SOL_MINT
          : balance.address;
      const metadata = lookupAddress ? imageMetadata.get(lookupAddress.toLowerCase()) : undefined;
      return {
        ...balance,
        image_url: balance.image_url ?? metadata?.image_url ?? null,
        name: balance.name ?? metadata?.name ?? null,
        symbol: balance.symbol ?? metadata?.symbol ?? null,
      };
    });

    return NextResponse.json(
      {
        data: {
          wallet_address: attributes.wallet_address ?? walletAddress,
          total_value_usd: attributes.total_value_usd ?? null,
          total_holdings: attributes.total_holdings ?? balances.length,
          networks: attributes.networks ?? [],
          balances: balancesWithImages,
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
