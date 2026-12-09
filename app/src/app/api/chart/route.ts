import { NextResponse, type NextRequest } from "next/server";
import { getCandles } from "@/lib/coingecko";
import { bySymbol } from "@/lib/tokens";

export const dynamic = "force-dynamic";

const FRAMES: Record<string, { tf: "minute" | "hour" | "day"; agg: number; limit: number }> = {
  "1h": { tf: "minute", agg: 1, limit: 60 },
  "6h": { tf: "minute", agg: 5, limit: 72 },
  "24h": { tf: "minute", agg: 15, limit: 96 },
  "7d": { tf: "hour", agg: 1, limit: 168 },
};

export async function GET(req: NextRequest) {
  const symbol = req.nextUrl.searchParams.get("symbol") ?? "";
  const range = req.nextUrl.searchParams.get("range") ?? "6h";
  const token = bySymbol(symbol);
  const f = FRAMES[range];
  if (!token || !f) return NextResponse.json({ error: "unknown symbol or range" }, { status: 400 });
  try {
    const candles = await getCandles(token, f.tf, f.agg, f.limit);
    return NextResponse.json({ symbol, range, candles, source: "CoinGecko API" });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
