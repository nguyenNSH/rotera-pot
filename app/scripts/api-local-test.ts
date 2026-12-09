// Exercises the web app's server routes against a local validator:
// faucet -> create room -> join -> pay via /api/pay-tx (CoinGecko-priced, server co-signed)
// -> bid -> /api/crank closes and settles the round -> taker claims the bag.
import { BN } from "@anchor-lang/core";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import devnet from "../src/lib/devnet.json";
import * as R from "../src/lib/rotera";

const APP = "http://localhost:3000";
const conn = new Connection("http://127.0.0.1:8899", "confirmed");
const prog = R.getProgram(conn);
const usdc = new PublicKey(devnet.usdcMint);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  (" + detail + ")" : ""}`);
  if (!ok) failures++;
};
const post = (path: string, body: unknown) =>
  fetch(APP + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

async function main() {
  const players = [Keypair.generate(), Keypair.generate(), Keypair.generate()];
  for (const p of players) {
    await conn.confirmTransaction(await conn.requestAirdrop(p.publicKey, LAMPORTS_PER_SOL), "confirmed");
    const f = await post("/api/faucet", { wallet: p.publicKey.toBase58() });
    if (f.error) throw new Error("faucet: " + f.error);
  }
  const bal = await getAccount(conn, R.ata(players[0].publicKey, usdc));
  check("faucet sends 300 test USDC", Number(bal.amount) === 300_000_000, String(bal.amount));
  const wif = new PublicKey(devnet.mints.WIF);
  const wifBal = await getAccount(conn, R.ata(players[0].publicKey, wif));
  check("faucet sends test WIF", Number(wifBal.amount) > 0, String(wifBal.amount));

  const id = new BN(Date.now());
  const [p1, p2, p3] = players;
  const circle = R.circlePda(p1.publicKey, id);
  await sendAndConfirmTransaction(
    conn,
    new Transaction().add(
      await R.createCircleIx(prog, { creator: p1.publicKey, usdcMint: usdc, id, name: "api test", size: 3, contribution: R.usd(5), interest: R.usd(1), roundSecs: 6 }),
      await R.joinIx(prog, p1.publicKey, circle, usdc),
    ),
    [p1],
  );
  for (const p of [p2, p3]) await sendAndConfirmTransaction(conn, new Transaction().add(await R.joinIx(prog, p.publicKey, circle, usdc)), [p]);

  // Pay through the server route (it prices WIF with CoinGecko and co-signs).
  const r = await post("/api/pay-tx", { circle: circle.toBase58(), player: p1.publicKey.toBase58(), symbol: "WIF" });
  if (r.error) throw new Error("pay-tx: " + r.error);
  const tx = Transaction.from(Buffer.from(r.tx, "base64"));
  tx.partialSign(p1);
  const sig = await conn.sendRawTransaction(tx.serialize());
  await conn.confirmTransaction(sig, "confirmed");
  console.log(`      paid ${r.tokenAmount} WIF at $${r.priceUsd} (CoinGecko) = $${r.usd}`);
  let c = await prog.account.circle.fetch(circle);
  const m1 = c.members.find((m) => m.wallet.equals(p1.publicKey))!;
  check("P1 marked as paid $5", R.fromUsd(m1.paidUsd) === 5, String(R.fromUsd(m1.paidUsd)));

  await sendAndConfirmTransaction(
    conn,
    new Transaction().add(await R.bidIx(prog, { player: p3.publicKey, circle, usdcMint: usdc, amount: R.usd(0.5), prevBidder: null })),
    [p3],
  );

  // Let the server crank the round.
  for (let i = 0; i < 40; i++) {
    const k = await post("/api/crank", { circle: circle.toBase58() });
    if (k.status === "settled") break;
    await sleep(1000);
  }
  c = await prog.account.circle.fetch(circle);
  check("server cranked round 1 to round 2", c.round === 2, String(c.round));
  const r1 = await prog.account.round.fetch(R.roundPda(circle, 1));
  check("round 1 taker = bidder P3", r1.taker.equals(p3.publicKey));

  await sendAndConfirmTransaction(
    conn,
    new Transaction().add(await R.claimIx(prog, { taker: p3.publicKey, circle, roundIndex: 1, mint: wif })),
    [p3],
  );
  const p3wif = await getAccount(conn, R.ata(p3.publicKey, wif));
  check("P3 claimed the WIF in the pot", Number(p3wif.amount) > Number(wifBal.amount), String(p3wif.amount));

  console.log(failures === 0 ? "\nALL API CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
