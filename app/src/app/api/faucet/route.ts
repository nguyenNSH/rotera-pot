// Devnet faucet: sends test USDC and test versions of every game token (about $25 each at CoinGecko prices),
// plus a little devnet SOL for fees. Limited to once every 10 minutes per wallet.
import { NextResponse, type NextRequest } from "next/server";
import {
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction } from "@solana/spl-token";
import { getMarket } from "@/lib/coingecko";
import { GAME_TOKENS } from "@/lib/tokens";
import { USDC_MINT, connection, mintFor, serverKeypair } from "@/lib/server";
import { ata } from "@/lib/rotera";

export const dynamic = "force-dynamic";

const last = new Map<string, number>();
const USDC_AMOUNT = 300;
const TOKEN_USD = 25;

export async function POST(req: NextRequest) {
  try {
    const { wallet } = (await req.json()) as { wallet: string };
    const to = new PublicKey(wallet);
    const prev = last.get(wallet) ?? 0;
    if (Date.now() - prev < 10 * 60_000) {
      return NextResponse.json({ error: "Faucet already used, try again in a few minutes" }, { status: 429 });
    }
    last.set(wallet, Date.now());

    const server = serverKeypair();
    const market = await getMarket();
    const mints: { mint: PublicKey; raw: bigint }[] = [{ mint: USDC_MINT(), raw: BigInt(USDC_AMOUNT * 1e6) }];
    for (const t of GAME_TOKENS) {
      const mint = mintFor(t.symbol);
      const price = market.find((m) => m.symbol === t.symbol)?.priceUsd ?? 0;
      if (!mint || !(price > 0)) continue;
      mints.push({ mint, raw: BigInt(Math.floor((TOKEN_USD / price) * 10 ** t.decimals)) });
    }

    // Small batches keep each transaction under the size limit.
    const ixs: TransactionInstruction[][] = [];
    for (let i = 0; i < mints.length; i += 3) {
      const batch: TransactionInstruction[] = [];
      for (const { mint, raw } of mints.slice(i, i + 3)) {
        const dest = ata(to, mint);
        batch.push(createAssociatedTokenAccountIdempotentInstruction(server.publicKey, dest, to, mint));
        batch.push(createMintToInstruction(mint, dest, server.publicKey, raw));
      }
      ixs.push(batch);
    }
    const sol = await connection.getBalance(to);
    if (sol < 0.05 * LAMPORTS_PER_SOL) {
      ixs[0].unshift(SystemProgram.transfer({ fromPubkey: server.publicKey, toPubkey: to, lamports: 0.1 * LAMPORTS_PER_SOL }));
    }
    const sigs: string[] = [];
    for (const batch of ixs) {
      sigs.push(await sendAndConfirmTransaction(connection, new Transaction().add(...batch), [server], { commitment: "confirmed" }));
    }
    return NextResponse.json({ ok: true, usdc: USDC_AMOUNT, tokenUsd: TOKEN_USD, signatures: sigs });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
