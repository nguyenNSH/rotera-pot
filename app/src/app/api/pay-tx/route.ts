// Builds a "pay into the pot" transaction: the server prices the token with CoinGecko, works out how many
// tokens equal the USD due, and co-signs as the price authority. The player signs and sends it.
import { NextResponse, type NextRequest } from "next/server";
import { PublicKey, Transaction } from "@solana/web3.js";
import { connection, serverKeypair } from "@/lib/server";
import { getProgram } from "@/lib/rotera";
import { buildPay, remainingDueMicro } from "@/lib/payments";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { circle: string; player: string; symbol: string; usd?: number };
    const circle = new PublicKey(body.circle);
    const player = new PublicKey(body.player);
    const prog = getProgram(connection);
    const c = await prog.account.circle.fetch(circle);
    if (c.status !== 1) return NextResponse.json({ error: "Room is not in play" }, { status: 400 });

    const remaining = remainingDueMicro(c, player);
    const wantMicro = body.usd ? Math.round(body.usd * 1e6) : remaining;
    if (wantMicro <= 0) return NextResponse.json({ error: "Nothing left to pay this round" }, { status: 400 });

    const { ix, raw, price, token } = await buildPay(prog, circle, c, player, body.symbol, wantMicro);
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({ feePayer: player, blockhash, lastValidBlockHeight }).add(ix);
    tx.partialSign(serverKeypair());
    return NextResponse.json({
      tx: tx.serialize({ requireAllSignatures: false }).toString("base64"),
      symbol: token.symbol,
      tokenAmount: raw / 10 ** token.decimals,
      usd: wantMicro / 1e6,
      priceUsd: price,
      priceSource: "CoinGecko API",
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
