// Opens a live demo room on devnet (one test player + bots, 5-minute rounds) and pays the first round,
// so the room page shows a pot with tokens and charts. Prints the room link.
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
const post = (p: string, b: unknown) =>
  fetch(APP + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());

async function main() {
  const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config/solana/id.json"), "utf8"))));
  const me = Keypair.generate();
  await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: me.publicKey, lamports: 0.1 * LAMPORTS_PER_SOL })), [admin]);
  const f = await post("/api/faucet", { wallet: me.publicKey.toBase58() });
  if (f.error) throw new Error("faucet: " + f.error);
  const size = Number(process.env.SIZE || 4);
  const id = new BN(Date.now());
  const circle = R.circlePda(me.publicKey, id);
  await sendAndConfirmTransaction(
    conn,
    new Transaction().add(
      await R.createCircleIx(prog, { creator: me.publicKey, usdcMint: usdc, id, name: process.env.NAME || "Friday degen pot", size, contribution: R.usd(10), interest: R.usd(1), roundSecs: Number(process.env.SECS || 300) }),
      await R.joinIx(prog, me.publicKey, circle, usdc),
    ),
    [me],
  );
  const b = await post("/api/bots", { circle: circle.toBase58() });
  if (b.error) throw new Error("bots: " + b.error);
  const r = await post("/api/pay-tx", { circle: circle.toBase58(), player: me.publicKey.toBase58(), symbol: process.env.TOKEN || "POPCAT" });
  if (r.error) throw new Error("pay: " + r.error);
  const tx = Transaction.from(Buffer.from(r.tx, "base64"));
  tx.partialSign(me);
  await conn.confirmTransaction(await conn.sendRawTransaction(tx.serialize()), "confirmed");
  await post("/api/crank", { circle: circle.toBase58() });
  console.log(`${APP}/room/${circle.toBase58()}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
