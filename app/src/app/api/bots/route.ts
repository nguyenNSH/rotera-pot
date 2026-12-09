// GET  /api/bots?circle=...  -> which seats in this room are practice bots
// POST /api/bots {circle}    -> fill every empty seat of an open room with a bot
import { NextResponse, type NextRequest } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { botWallets, fillWithBots } from "@/lib/bots";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const circle = new PublicKey(req.nextUrl.searchParams.get("circle") ?? "");
    return NextResponse.json({ bots: botWallets(circle) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

const filling = new Set<string>();

export async function POST(req: NextRequest) {
  const { circle } = (await req.json()) as { circle: string };
  if (filling.has(circle)) return NextResponse.json({ error: "Already filling this room" }, { status: 409 });
  filling.add(circle);
  try {
    const joined = await fillWithBots(new PublicKey(circle));
    return NextResponse.json({ ok: true, joined });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  } finally {
    filling.delete(circle);
  }
}
