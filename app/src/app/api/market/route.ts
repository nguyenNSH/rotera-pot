import { NextResponse } from "next/server";
import { getMarket, usingProKey } from "@/lib/coingecko";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const tokens = await getMarket();
    return NextResponse.json({ tokens, source: "CoinGecko API", pro: usingProKey(), at: Date.now() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
