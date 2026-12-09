// Lists every room on-chain (cached a few seconds so the lobby does not hammer the RPC).
import { NextResponse } from "next/server";
import { connection } from "@/lib/server";
import { getProgram } from "@/lib/rotera";
import { botWallets } from "@/lib/bots";

export const dynamic = "force-dynamic";

let cache: { at: number; data: unknown } | null = null;

export async function GET() {
  if (cache && Date.now() - cache.at < 5_000) return NextResponse.json(cache.data);
  try {
    const prog = getProgram(connection);
    const all = await prog.account.circle.all();
    const rooms = all.map(({ publicKey, account: c }) => {
      const bots = new Set(botWallets(publicKey));
      return {
      address: publicKey.toBase58(),
      name: c.name,
      creator: c.creator.toBase58(),
      size: c.size,
      joined: c.joined,
      status: c.status,
      round: c.round,
      roundEnd: c.roundEnd.toNumber(),
      roundSecs: c.roundSecs,
      contribution: c.contribution.toNumber() / 1e6,
      interest: c.interest.toNumber() / 1e6,
      deposit: c.depositEach.toNumber() / 1e6,
      topBid: c.topBid.toNumber() / 1e6,
      players: c.members.slice(0, c.joined).map((m) => m.wallet.toBase58()),
      bots: c.members.slice(0, c.joined).filter((m) => bots.has(m.wallet.toBase58())).length,
      };
    });
    rooms.sort((a, b) => a.status - b.status || b.roundEnd - a.roundEnd);
    const data = { rooms, at: Date.now() };
    cache = { at: Date.now(), data };
    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
