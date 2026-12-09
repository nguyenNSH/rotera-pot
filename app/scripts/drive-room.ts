// Keep calling the app's crank for a room until the game ends, printing bot moves and settlements.
import { Connection, PublicKey } from "@solana/web3.js";
import devnet from "../src/lib/devnet.json";
import * as R from "../src/lib/rotera";

const room = new PublicKey(process.argv[2]);
const conn = new Connection(devnet.rpc, "confirmed");
const prog = R.getProgram(conn);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const t0 = Date.now();
  for (;;) {
    let finished = false;
    try {
      const k = await fetch("http://localhost:3000/api/crank", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ circle: room.toBase58() }),
      }).then((r) => r.json());
      if (k.bots?.length) for (const l of k.bots) console.log("bot:", l);
      if (k.status === "settled") console.log(`round ${k.round} settled`);
      if (k.status === "not-active") finished = true;
      if (k.error) console.log("crank error:", String(k.error).slice(0, 120));
    } catch (e) {
      console.log("retry:", (e as Error).message.slice(0, 80));
    }
    if (finished || Date.now() - t0 > 7 * 60_000) break;
    await sleep(8000);
  }
  await sleep(2000);
  const c = await prog.account.circle.fetch(room);
  const rounds = await prog.account.round.fetchMultiple(Array.from({ length: c.size }, (_, i) => R.roundPda(room, i + 1)));
  for (const r of rounds) {
    if (r) {
      console.log(
        `round ${r.index}: taker ${r.taker.toBase58().slice(0, 4)} pot $${R.fromUsd(r.potUsd)} auto $${R.fromUsd(r.autoPaidUsd)} bid $${R.fromUsd(r.winningBid)}`,
      );
    }
  }
  console.log("status:", ["open", "live", "finished"][c.status], "round", c.round);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
