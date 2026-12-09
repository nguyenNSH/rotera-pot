// End-to-end check of the game rules on a local validator.
// 3 players, V = 10, r = 1, deposit = (3 - 1) * 11 = 22 USDC each.
//   Round 1: P1 pays with a token, P2 bids 2 USDC (wins), P3 pays nothing (auto-paid from deposit).
//   Round 2: nobody bids, P1 raises a hand (wins). P2 owes V + r, P3 owes V, both auto-paid.
//   Round 3: P3 is the only one left. P1 and P2 owe V + r, auto-paid.
// Expected withdrawals: P1 = 22 - 11 + 1 = 12, P2 = 22 - 11 - 11 = 0, P3 = 22 - 10 - 10 + 1 = 3.
import { BN } from "@anchor-lang/core";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  sendAndConfirmTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { createMint, getAccount, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import * as R from "../src/lib/rotera";

const conn = new Connection("http://127.0.0.1:8899", "confirmed");
const prog = R.getProgram(conn);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  (" + detail + ")" : ""}`);
  if (!ok) failures++;
};

async function send(ixs: TransactionInstruction[], signers: Keypair[]) {
  const tx = new Transaction().add(...ixs);
  return sendAndConfirmTransaction(conn, tx, signers, { commitment: "confirmed" });
}

async function fund(k: PublicKey) {
  const sig = await conn.requestAirdrop(k, 10 * LAMPORTS_PER_SOL);
  await conn.confirmTransaction(sig, "confirmed");
}

async function circleState(circle: PublicKey) {
  return prog.account.circle.fetch(circle);
}

async function closeRound(cranker: Keypair, circle: PublicKey, usdc: PublicKey, index: number) {
  for (;;) {
    const c = await circleState(circle);
    const now = (await conn.getBlockTime(await conn.getSlot())) ?? 0;
    if (now >= c.roundEnd.toNumber()) break;
    await sleep(500);
  }
  await send([await R.requestDrawIx(prog, cranker.publicKey, circle)], [cranker]);
  const c = await circleState(circle);
  while ((await conn.getSlot()) <= c.drawSlot.toNumber()) await sleep(300);
  await send([await R.settleIx(prog, { cranker: cranker.publicKey, circle, usdcMint: usdc, roundIndex: index })], [cranker]);
}

async function main() {
  const admin = Keypair.generate();
  const priceAuth = Keypair.generate();
  const [p1, p2, p3] = [Keypair.generate(), Keypair.generate(), Keypair.generate()];
  for (const k of [admin, p1, p2, p3]) await fund(k.publicKey);

  const usdc = await createMint(conn, admin, admin.publicKey, null, 6);
  const tokA = await createMint(conn, admin, admin.publicKey, null, 6);
  for (const p of [p1, p2, p3]) {
    const a = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, p.publicKey);
    await mintTo(conn, admin, usdc, a.address, admin, 100_000_000);
  }
  const a1 = await getOrCreateAssociatedTokenAccount(conn, admin, tokA, p1.publicKey);
  await mintTo(conn, admin, tokA, a1.address, admin, 1_000_000_000);

  await send([await R.initConfigIx(prog, admin.publicKey, usdc, priceAuth.publicKey)], [admin]);

  const id = new BN(1);
  const circle = R.circlePda(p1.publicKey, id);
  await send(
    [
      await R.createCircleIx(prog, {
        creator: p1.publicKey,
        usdcMint: usdc,
        id,
        name: "e2e room",
        size: 3,
        contribution: R.usd(10),
        interest: R.usd(1),
        roundSecs: 3,
      }),
    ],
    [p1],
  );
  let c = await circleState(circle);
  check("deposit = (N-1)*(V+r) = 22", R.fromUsd(c.depositEach) === 22, String(R.fromUsd(c.depositEach)));

  for (const p of [p1, p2, p3]) await send([await R.joinIx(prog, p.publicKey, circle, usdc)], [p]);
  c = await circleState(circle);
  check("room starts when full", c.status === R.STATUS.ACTIVE && c.round === 1);

  // Round 1
  await send(
    [
      await R.payIx(prog, {
        player: p1.publicKey,
        priceAuthority: priceAuth.publicKey,
        circle,
        roundIndex: 1,
        mint: tokA,
        amount: new BN(5_000_000),
        usdValue: R.usd(10),
      }),
    ],
    [p1, priceAuth],
  );
  // A payment without the price authority's signature must fail.
  let rejected = false;
  try {
    const ix = await R.payIx(prog, {
      player: p1.publicKey,
      priceAuthority: p1.publicKey,
      circle,
      roundIndex: 1,
      mint: tokA,
      amount: new BN(1),
      usdValue: R.usd(1000),
    });
    await send([ix], [p1]);
  } catch {
    rejected = true;
  }
  check("payment without price authority is rejected", rejected);

  await send([await R.bidIx(prog, { player: p3.publicKey, circle, usdcMint: usdc, amount: R.usd(1), prevBidder: null })], [p3]);
  c = await circleState(circle);
  await send(
    [await R.bidIx(prog, { player: p2.publicKey, circle, usdcMint: usdc, amount: R.usd(2), prevBidder: c.topBidder })],
    [p2],
  );
  const p3usdc = await getAccount(conn, R.ata(p3.publicKey, usdc));
  check("outbid player is refunded", Number(p3usdc.amount) === 100_000_000 - 22_000_000, String(p3usdc.amount));

  await closeRound(admin, circle, usdc, 1);
  const r1 = await prog.account.round.fetch(R.roundPda(circle, 1));
  c = await circleState(circle);
  const m = (k: Keypair) => c.members.find((x) => x.wallet.equals(k.publicKey))!;
  check("round 1 taker = top bidder P2", r1.taker.equals(p2.publicKey));
  check("P3 unpaid V taken from deposit", R.fromUsd(m(p3).deposit) === 12, String(R.fromUsd(m(p3).deposit)));
  check("bid split between P1 and P3", R.fromUsd(m(p1).credit) === 1 && R.fromUsd(m(p3).credit) === 1);
  check("pot value = 10 (token) + 10 (auto)", R.fromUsd(r1.potUsd) === 20, String(R.fromUsd(r1.potUsd)));

  await send([await R.claimIx(prog, { taker: p2.publicKey, circle, roundIndex: 1, mint: tokA })], [p2]);
  await send([await R.claimIx(prog, { taker: p2.publicKey, circle, roundIndex: 1, mint: usdc })], [p2]);
  const p2tok = await getAccount(conn, R.ata(p2.publicKey, tokA));
  check("P2 received the tokens in the pot", Number(p2tok.amount) === 5_000_000);

  let notTaker = false;
  try {
    await send([await R.claimIx(prog, { taker: p1.publicKey, circle, roundIndex: 1, mint: tokA })], [p1]);
  } catch {
    notTaker = true;
  }
  check("only the taker can claim", notTaker);

  // Round 2
  await send([await R.raiseHandIx(prog, p1.publicKey, circle)], [p1]);
  await closeRound(admin, circle, usdc, 2);
  const r2 = await prog.account.round.fetch(R.roundPda(circle, 2));
  c = await circleState(circle);
  check("round 2 taker = hand raiser P1", r2.taker.equals(p1.publicKey));
  check("P2 (already took) auto-paid V + r", R.fromUsd(m(p2).deposit) === 11, String(R.fromUsd(m(p2).deposit)));
  check("P3 auto-paid V", R.fromUsd(m(p3).deposit) === 2, String(R.fromUsd(m(p3).deposit)));

  // Round 3
  await closeRound(admin, circle, usdc, 3);
  const r3 = await prog.account.round.fetch(R.roundPda(circle, 3));
  c = await circleState(circle);
  check("round 3 taker = last one left P3", r3.taker.equals(p3.publicKey));
  check("room finished", c.status === R.STATUS.FINISHED);
  check("P1 auto-paid V + r", R.fromUsd(m(p1).deposit) === 11, String(R.fromUsd(m(p1).deposit)));
  check("P2 deposit used up", R.fromUsd(m(p2).deposit) === 0, String(R.fromUsd(m(p2).deposit)));

  const before = async (k: Keypair) => Number((await getAccount(conn, R.ata(k.publicKey, usdc))).amount);
  const b = [await before(p1), await before(p2), await before(p3)];
  for (const p of [p1, p2, p3]) await send([await R.withdrawIx(prog, p.publicKey, circle, usdc)], [p]);
  const a = [await before(p1), await before(p2), await before(p3)];
  check("P1 withdraws 12", (a[0] - b[0]) / 1e6 === 12, String((a[0] - b[0]) / 1e6));
  check("P2 withdraws 0", (a[1] - b[1]) / 1e6 === 0, String((a[1] - b[1]) / 1e6));
  check("P3 withdraws 3", (a[2] - b[2]) / 1e6 === 3, String((a[2] - b[2]) / 1e6));
  const vault = await getAccount(conn, R.ata(circle, usdc));
  check("room vault is empty at the end", Number(vault.amount) === 0, String(vault.amount));

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
