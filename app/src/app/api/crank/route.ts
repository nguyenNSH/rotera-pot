// Moves a room forward when a round has ended: close the round (fix the draw slot), then settle it.
// Anyone could do this on-chain; the server does it so players never have to.
import { NextResponse, type NextRequest } from "next/server";
import { PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { connection, serverKeypair } from "@/lib/server";
import { STATUS, getProgram, requestDrawIx, settleIx } from "@/lib/rotera";
import { runBots } from "@/lib/bots";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const busy = new Set<string>();

export async function POST(req: NextRequest) {
  const { circle: addr } = (await req.json()) as { circle: string };
  if (busy.has(addr)) return NextResponse.json({ status: "busy" });
  busy.add(addr);
  try {
    const circle = new PublicKey(addr);
    const prog = getProgram(connection);
    const server = serverKeypair();
    const c = await prog.account.circle.fetch(circle);
    if (c.status !== STATUS.ACTIVE) return NextResponse.json({ status: "not-active" });

    const slot = await connection.getSlot("confirmed");
    const now = (await connection.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
    if (c.drawSlot.toNumber() === 0) {
      if (now < c.roundEnd.toNumber()) {
        // Round still open: practice bots (if any) make their moves.
        const bots = await runBots(circle, c);
        return NextResponse.json({ status: "running", secondsLeft: c.roundEnd.toNumber() - now, bots });
      }
      const ix = await requestDrawIx(prog, server.publicKey, circle);
      const sig = await sendAndConfirmTransaction(connection, new Transaction().add(ix), [server], { commitment: "confirmed" });
      return NextResponse.json({ status: "draw-requested", signature: sig });
    }
    if (slot <= c.drawSlot.toNumber()) return NextResponse.json({ status: "waiting-draw-slot" });
    const ix = await settleIx(prog, { cranker: server.publicKey, circle, usdcMint: c.usdcMint, roundIndex: c.round });
    const sig = await sendAndConfirmTransaction(connection, new Transaction().add(ix), [server], { commitment: "confirmed" });
    return NextResponse.json({ status: "settled", round: c.round, signature: sig });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  } finally {
    busy.delete(addr);
  }
}
