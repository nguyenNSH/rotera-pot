// Full game on devnet: one human test wallet + 2 practice bots, 3 rounds of 60 s, driven through the app's API.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BN } from "@anchor-lang/core";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import devnet from "../src/lib/devnet.json";
import * as R from "../src/lib/rotera";

const APP = process.env.APP || "http://localhost:3000";
const conn = new Connection(devnet.rpc, "confirmed");
const prog = R.getProgram(conn);
const usdc = new PublicKey(devnet.usdcMint);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const post = (p: string, b: unknown) =>
  fetch(APP + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());

async function main() {
  const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config/solana/id.json"), "utf8"))));
  const me = Keypair.generate();
  await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: me.publicKey, lamports: 0.1 * LAMPORTS_PER_SOL })), [admin]);
  const f = await post("/api/faucet", { wallet: me.publicKey.toBase58() });
  if (f.error) throw new Error("faucet: " + f.error);

  const id = new BN(Date.now());
  const circle = R.circlePda(me.publicKey, id);
  await sendAndConfirmTransaction(
    conn,
    new Transaction().add(
      await R.createCircleIx(prog, { creator: me.publicKey, usdcMint: usdc, id, name: "bot test", size: 3, contribution: R.usd(5), interest: R.usd(1), roundSecs: 60 }),
      await R.joinIx(prog, me.publicKey, circle, usdc),
    ),
    [me],
  );
  console.log("room", circle.toBase58());
  const b = await post("/api/bots", { circle: circle.toBase58() });
  if (b.error) throw new Error("bots: " + b.error);
  console.log("bots joined:", b.joined.length);

  let paidRound = 0;
  const t0 = Date.now();
  for (;;) {
    const c = await prog.account.circle.fetch(circle);
    if (c.status === 2) break;
    if (c.status === 1 && paidRound !== c.round) {
      const r = await post("/api/pay-tx", { circle: circle.toBase58(), player: me.publicKey.toBase58(), symbol: "WIF" });
      if (!r.error) {
        const tx = Transaction.from(Buffer.from(r.tx, "base64"));
        tx.partialSign(me);
        await conn.confirmTransaction(await conn.sendRawTransaction(tx.serialize()), "confirmed");
        console.log(`round ${c.round}: I paid ${r.tokenAmount.toFixed(2)} WIF ($${r.usd})`);
      } else console.log(`round ${c.round}: pay skipped (${r.error})`);
      paidRound = c.round;
    }
    const k = await post("/api/crank", { circle: circle.toBase58() });
    if (k.bots?.length) for (const l of k.bots) console.log(`round ${c.round} bot: ${l}`);
    if (k.status === "settled") console.log(`round ${k.round} settled`);
    if (k.error) console.log("crank error:", k.error);
    if (Date.now() - t0 > 8 * 60_000) throw new Error("timeout");
    await sleep(5000);
  }
  const c = await prog.account.circle.fetch(circle);
  const rounds = await prog.account.round.fetchMultiple([1, 2, 3].map((i) => R.roundPda(circle, i)));
  for (const r of rounds) {
    if (!r) continue;
    console.log(`round ${r.index}: taker ${r.taker.toBase58().slice(0, 4)}${r.taker.equals(me.publicKey) ? " (me)" : ""} pot $${R.fromUsd(r.potUsd)} bid $${R.fromUsd(r.winningBid)}`);
  }
  console.log("finished:", c.status === 2, "| my deposit left $" + R.fromUsd(c.members.find((m) => m.wallet.equals(me.publicKey))!.deposit));
  console.log("room page:", `${APP}/room/${circle.toBase58()}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
