// One-time devnet setup after the program is deployed:
//  1. creates the server key (price authority + test-token faucet + round cranker) in .env.local if missing,
//  2. funds it with devnet SOL from the deploy wallet,
//  3. creates test USDC and one test token per game token (same decimals as the real token),
//  4. initialises the program config, and writes src/lib/devnet.json.
// Safe to re-run: existing mints and config are kept.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import bs58 from "bs58";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { createMint } from "@solana/spl-token";
import { GAME_TOKENS } from "../src/lib/tokens";
import * as R from "../src/lib/rotera";

const APP = path.resolve(__dirname, "..");
const ENV = path.join(APP, ".env.local");
const DEVNET_JSON = path.join(APP, "src/lib/devnet.json");
const RPC = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
const conn = new Connection(RPC, "confirmed");

function readEnv(): Record<string, string> {
  if (!fs.existsSync(ENV)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(ENV, "utf8")
      .split("\n")
      .filter((l) => l.includes("="))
      .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
  );
}

async function main() {
  const admin = Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config/solana/id.json"), "utf8"))),
  );
  console.log("deploy wallet:", admin.publicKey.toBase58(), (await conn.getBalance(admin.publicKey)) / LAMPORTS_PER_SOL, "SOL");

  // 1. Server key
  const env = readEnv();
  let server: Keypair;
  if (env.SERVER_SECRET) {
    server = Keypair.fromSecretKey(bs58.decode(env.SERVER_SECRET));
  } else {
    server = Keypair.generate();
    fs.appendFileSync(ENV, `${fs.existsSync(ENV) && !fs.readFileSync(ENV, "utf8").endsWith("\n") ? "\n" : ""}SERVER_SECRET=${bs58.encode(server.secretKey)}\n`);
    console.log("created server key and saved it to .env.local");
  }
  console.log("server key:", server.publicKey.toBase58());

  // 2. Fund the server key
  const bal = await conn.getBalance(server.publicKey);
  if (bal < 1 * LAMPORTS_PER_SOL) {
    const lamports = Math.round(1.5 * LAMPORTS_PER_SOL) - bal;
    await sendAndConfirmTransaction(
      conn,
      new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: server.publicKey, lamports })),
      [admin],
    );
    console.log("funded server key");
  }

  // 3. Test mints (mint authority = server key, so the faucet can mint)
  const devnet = JSON.parse(fs.readFileSync(DEVNET_JSON, "utf8"));
  devnet.programId = R.PROGRAM_ID.toBase58();
  devnet.serverPubkey = server.publicKey.toBase58();
  devnet.rpc = RPC.includes("api.devnet.solana.com") ? RPC : "https://api.devnet.solana.com";
  if (!devnet.usdcMint) {
    devnet.usdcMint = (await createMint(conn, admin, server.publicKey, null, 6)).toBase58();
    console.log("test USDC:", devnet.usdcMint);
  }
  devnet.mints = devnet.mints || {};
  for (const t of GAME_TOKENS) {
    if (devnet.mints[t.symbol]) continue;
    devnet.mints[t.symbol] = (await createMint(conn, admin, server.publicKey, null, t.decimals)).toBase58();
    console.log(`test ${t.symbol}:`, devnet.mints[t.symbol]);
    fs.writeFileSync(DEVNET_JSON, JSON.stringify(devnet, null, 2) + "\n");
  }
  fs.writeFileSync(DEVNET_JSON, JSON.stringify(devnet, null, 2) + "\n");

  // 4. Program config
  const prog = R.getProgram(conn);
  const cfg = await prog.account.config.fetchNullable(R.configPda());
  if (!cfg) {
    const ix = await R.initConfigIx(prog, admin.publicKey, new PublicKey(devnet.usdcMint), server.publicKey);
    await sendAndConfirmTransaction(conn, new Transaction().add(ix), [admin]);
    console.log("program config initialised");
  } else {
    console.log("program config already exists; price authority =", cfg.priceAuthority.toBase58());
  }
  console.log("\nwrote", DEVNET_JSON);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
