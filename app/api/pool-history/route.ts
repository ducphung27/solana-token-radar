import { get, list, put } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

type PoolAttributes = {
  address?: string;
  name?: string;
  pool_created_at?: string;
  base_token_price_usd?: string | number;
  reserve_in_usd?: string | number;
  volume_usd?: { h24?: string | number };
  price_change_percentage?: { h24?: string | number };
};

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

function numeric(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function validAddress(address: string) {
  return /^[1-9A-HJ-NP-Za-km-z]{25,50}$/.test(address);
}

function snapshotPath(address: string, now: Date) {
  const intervalMs = 15 * 60 * 1000;
  const bucket = Math.floor(now.getTime() / intervalMs) * intervalMs;
  const bucketName = new Date(bucket).toISOString().replace(/[:.]/g, "-");
  return `pool-history/${address}/${bucketName}.json`;
}

async function readSnapshot(pathname: string): Promise<PoolHistorySnapshot | null> {
  const saved = await get(pathname, { access: "private" });
  if (!saved || saved.statusCode !== 200) return null;
  try {
    const body = await new Response(saved.stream).text();
    return JSON.parse(body) as PoolHistorySnapshot;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  if (!process.env.COINGECKO_API_KEY) {
    return NextResponse.json({ error: "Server is missing COINGECKO_API_KEY." }, { status: 500 });
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "Pool history storage is not configured." }, { status: 503 });
  }

  let address = "";
  try {
    const body = await request.json();
    address = typeof body?.address === "string" ? body.address.trim() : "";
  } catch {
    return NextResponse.json({ error: "A JSON body containing a pool address is required." }, { status: 400 });
  }
  if (!validAddress(address)) {
    return NextResponse.json({ error: "A valid Solana pool address is required." }, { status: 400 });
  }

  const now = new Date();
  const pathname = snapshotPath(address, now);

  try {
    // Only one record per pool per 15-minute bucket. Repeated visitors reuse it
    // instead of spending another CoinGecko request in the same interval.
    const existing = await readSnapshot(pathname);
    if (existing) {
      return NextResponse.json({ snapshot: existing, stored: false, reason: "interval-already-recorded" });
    }

    const poolUrl = new URL(
      `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools/${encodeURIComponent(address)}`
    );
    poolUrl.searchParams.set("include", "dex");

    const response = await fetch(poolUrl.toString(), {
      headers: {
        accept: "application/json",
        "x-cg-pro-api-key": process.env.COINGECKO_API_KEY,
      },
      cache: "no-store",
    });

    if (!response.ok) {
      const detail = await response.text();
      return NextResponse.json(
        { error: `CoinGecko pool lookup returned HTTP ${response.status}.`, detail: detail.slice(0, 250) },
        { status: response.status }
      );
    }

    const payload = await response.json();
    const pool = payload?.data;
    const attributes = pool?.attributes as PoolAttributes | undefined;
    if (!attributes) {
      return NextResponse.json({ error: "CoinGecko did not return pool attributes." }, { status: 502 });
    }

    const dexId = pool?.relationships?.dex?.data?.id as string | undefined;
    const included = Array.isArray(payload?.included) ? payload.included : [];
    const dex = included.find((item: { id?: string; type?: string }) => item.id === dexId && item.type === "dex");

    const snapshot: PoolHistorySnapshot = {
      address,
      pool_name: attributes.name ?? "Solana pool",
      dex_name: dex?.attributes?.name ?? null,
      recorded_at: now.toISOString(),
      pool_created_at: attributes.pool_created_at ?? null,
      price_usd: numeric(attributes.base_token_price_usd),
      liquidity_usd: numeric(attributes.reserve_in_usd),
      volume_24h_usd: numeric(attributes.volume_usd?.h24),
      price_change_24h: numeric(attributes.price_change_percentage?.h24),
    };

    try {
      await put(pathname, JSON.stringify(snapshot), {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: false,
        contentType: "application/json",
        cacheControlMaxAge: 60,
      });
    } catch (writeError) {
      // Concurrent visitors may race to write the same 15-minute bucket.
      const savedByAnotherRequest = await readSnapshot(pathname);
      if (savedByAnotherRequest) {
        return NextResponse.json({ snapshot: savedByAnotherRequest, stored: false, reason: "concurrent-snapshot" });
      }
      throw writeError;
    }

    return NextResponse.json({ snapshot, stored: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save pool history.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function GET(request: NextRequest) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "Pool history storage is not configured." }, { status: 503 });
  }
  const address = request.nextUrl.searchParams.get("address")?.trim() ?? "";
  if (!validAddress(address)) {
    return NextResponse.json({ error: "A valid Solana pool address is required." }, { status: 400 });
  }

  try {
    const prefix = `pool-history/${address}/`;
    const firstPage = await list({ prefix, limit: 1000 });
    let blobs = [...firstPage.blobs];
    let cursor = firstPage.cursor;
    let pages = 1;

    while (firstPage.hasMore && cursor && pages < 5) {
      const next = await list({ prefix, limit: 1000, cursor });
      blobs = blobs.concat(next.blobs);
      cursor = next.cursor;
      pages += 1;
      if (!next.hasMore) break;
    }

    const latest = blobs
      .sort((a, b) => a.pathname.localeCompare(b.pathname))
      .slice(-192);

    const snapshots: PoolHistorySnapshot[] = [];
    for (let index = 0; index < latest.length; index += 8) {
      const batch = latest.slice(index, index + 8);
      const results = await Promise.all(batch.map(async (blob) => {
        try {
          return await readSnapshot(blob.pathname);
        } catch {
          return null;
        }
      }));
      for (const snapshot of results) if (snapshot) snapshots.push(snapshot);
    }

    snapshots.sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
    return NextResponse.json(
      { address, snapshots, total: snapshots.length, interval_minutes: 15, truncated: blobs.length > 192 },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to read pool history.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
