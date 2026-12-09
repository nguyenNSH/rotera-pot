// Server-only practice bots. A bot is an ordinary player wallet; the server derives its key from the server
// secret, the room and the seat, so nothing has to be stored. Bots read CoinGecko data to decide:
//  - pay with the token that is falling hardest (dump the weakest bag into the pot),
//  - bid when the tokens already in the pot are pumping, otherwise sometimes raise a hand.
// The same decide() logic is meant to back a CLI / MCP tool so AI agents can play too.
import "server-only";
import { createHash } from "node:crypto";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction } from "@solana/spl-token";
import { USDC_MINT, connection, mintFor, serverKeypair, symbolForMint } from "./server";
import { getMarket, type TokenMarket } from "./coingecko";
import { GAME_TOKENS } from "./tokens";
import { ata, bidIx, getProgram, joinIx, raiseHandIx, roundPda, usd } from "./rotera";
import { buildPay, remainingDueMicro } from "./payments";

type Prog = ReturnType<typeof getProgram>;
type CircleData = Awaited<ReturnType<Prog["account"]["circle"]["fetch"]>>;

const MAX_SEATS = 12;

export function botKeypair(circle: PublicKey, seat: number): Keypair {
  const seed = createHash("sha256")
    .update(serverKeypair().secretKey)
    .update(circle.toBuffer())
    .update(Buffer.from(`rotera-bot-${seat}`))
    .digest();
  return Keypair.fromSeed(seed);
}

/** Wallets of every bot that could sit in this room (seats 0..11). */
export function botWallets(circle: PublicKey): string[] {
  return Array.from({ length: MAX_SEATS }, (_, i) => botKeypair(circle, i).publicKey.toBase58());
}

async function send(ixs: TransactionInstruction[], signers: Keypair[]) {
  const server = serverKeypair();
  const tx = new Transaction().add(...ixs);
  tx.feePayer = server.publicKey;
  return sendAndConfirmTransaction(connection, tx, [server, ...signers.filter((s) => !s.publicKey.equals(server.publicKey))], {
    commitment: "confirmed",
  });
}

/** Fill every empty seat of an open room with a funded bot. */
export async function fillWithBots(circle: PublicKey) {
  const prog = getProgram(connection);
  const c = await prog.account.circle.fetch(circle);
  if (c.status !== 0) throw new Error("Room is not open");
  const server = serverKeypair();
  const market = await getMarket();
  const deposit = c.depositEach.toNumber();
  const perRound = c.contribution.add(c.interest).toNumber() / 1e6;
  const taken = new Set(c.members.slice(0, c.joined).map((m) => m.wallet.toBase58()));
  const joined: string[] = [];

  let seat = 0;
  for (let n = c.joined; n < c.size; n++) {
    let bot = botKeypair(circle, seat);
    while (taken.has(bot.publicKey.toBase58())) bot = botKeypair(circle, ++seat);
    seat++;

    // SOL for account rent, test USDC for the deposit plus bids, and three random test tokens to pay with.
    const fund: TransactionInstruction[] = [
      SystemProgram.transfer({ fromPubkey: server.publicKey, toPubkey: bot.publicKey, lamports: 0.03 * LAMPORTS_PER_SOL }),
    ];
    const usdc = USDC_MINT();
    fund.push(createAssociatedTokenAccountIdempotentInstruction(server.publicKey, ata(bot.publicKey, usdc), bot.publicKey, usdc));
    fund.push(createMintToInstruction(usdc, ata(bot.publicKey, usdc), server.publicKey, BigInt(deposit + 20_000_000)));
    await send(fund, []);

    const picks = [...GAME_TOKENS].sort(() => Math.random() - 0.5).slice(0, 3);
    const tokenIxs: TransactionInstruction[] = [];
    for (const t of picks) {
      const mint = mintFor(t.symbol);
      const price = market.find((m) => m.symbol === t.symbol)?.priceUsd ?? 0;
      if (!mint || !(price > 0)) continue;
      const raw = BigInt(Math.floor(((c.size * perRound * 1.5) / price) * 10 ** t.decimals));
      tokenIxs.push(createAssociatedTokenAccountIdempotentInstruction(server.publicKey, ata(bot.publicKey, mint), bot.publicKey, mint));
      tokenIxs.push(createMintToInstruction(mint, ata(bot.publicKey, mint), server.publicKey, raw));
    }
    await send(tokenIxs, []);
    await send([await joinIx(prog, bot.publicKey, circle, usdc)], [bot]);
    joined.push(bot.publicKey.toBase58());
    taken.add(bot.publicKey.toBase58());
  }
  return joined;
}

export type Decision = { pay?: string; bid?: number; raiseHand?: boolean; reason: string };

/**
 * One bot's move for the current round, from CoinGecko data only.
 * potMomentum: average 24h change of the tokens already in the pot, weighted by value.
 */
export function decide(args: {
  owesMicro: number;
  holdings: string[];
  market: TokenMarket[];
  potMomentum: number;
  hasTaken: boolean;
  handRaised: boolean;
  topBid: number;
  contribution: number;
  amTopBidder: boolean;
}): Decision {
  const d: Decision = { reason: "" };
  if (args.owesMicro > 0 && args.holdings.length) {
    const ranked = args.market
      .filter((m) => args.holdings.includes(m.symbol))
      .sort((a, b) => (a.change24h ?? 0) - (b.change24h ?? 0));
    d.pay = ranked[0]?.symbol ?? args.holdings[0];
    d.reason += `pay with ${d.pay} (weakest 24h). `;
  }
  if (!args.hasTaken && !args.amTopBidder) {
    if (args.potMomentum > 1 && Math.random() < 0.5) {
      d.bid = Math.round((args.topBid + args.contribution * (0.05 + Math.random() * 0.1)) * 100) / 100;
      d.reason += `bid ${d.bid} (pot pumping ${args.potMomentum.toFixed(1)}%). `;
    } else if (!args.handRaised && Math.random() < 0.3) {
      d.raiseHand = true;
      d.reason += "raise hand. ";
    }
  }
  return d;
}

const lastMove = new Map<string, number>();

/** Let every bot in a live room make its move (at most once per room every 15 s). */
export async function runBots(circle: PublicKey, c: CircleData) {
  const key = `${circle.toBase58()}:${c.round}`;
  if (Date.now() - (lastMove.get(key) ?? 0) < 15_000) return [];
  lastMove.set(key, Date.now());

  const prog = getProgram(connection);
  const bots = new Map(Array.from({ length: MAX_SEATS }, (_, i) => botKeypair(circle, i)).map((k) => [k.publicKey.toBase58(), k]));
  const members = c.members.slice(0, c.joined).filter((m) => bots.has(m.wallet.toBase58()));
  if (!members.length) return [];

  const market = await getMarket();
  // Momentum of what is already in the pot.
  const pot = await connection.getParsedTokenAccountsByOwner(roundPda(circle, c.round), {
    programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
  });
  let w = 0;
  let mom = 0;
  for (const a of pot.value) {
    const info = a.account.data.parsed.info as { mint: string; tokenAmount: { uiAmount: number } };
    const s = symbolForMint(info.mint);
    const m = market.find((x) => x.symbol === s);
    if (!m) continue;
    const v = (info.tokenAmount.uiAmount ?? 0) * m.priceUsd;
    w += v;
    mom += v * (m.change24h ?? 0);
  }
  const potMomentum = w > 0 ? mom / w : 0;

  const log: string[] = [];
  let topBid = c.topBid.toNumber() / 1e6;
  let topBidder = c.topBidder;
  for (const m of members) {
    const bot = bots.get(m.wallet.toBase58())!;
    // One RPC call per bot for all its token balances (the public devnet RPC rate-limits hard).
    const accounts = await connection
      .getParsedTokenAccountsByOwner(bot.publicKey, { programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA") })
      .catch(() => ({ value: [] as Awaited<ReturnType<typeof connection.getParsedTokenAccountsByOwner>>["value"] }));
    const holdings = accounts.value
      .map((a) => a.account.data.parsed.info as { mint: string; tokenAmount: { uiAmount: number } })
      .filter((i) => (i.tokenAmount.uiAmount ?? 0) > 0)
      .map((i) => symbolForMint(i.mint))
      .filter((s): s is string => !!s);
    const d = decide({
      owesMicro: remainingDueMicro(c, bot.publicKey),
      holdings,
      market,
      potMomentum,
      hasTaken: m.takenRound !== 0,
      handRaised: m.handRound === c.round,
      topBid,
      contribution: c.contribution.toNumber() / 1e6,
      amTopBidder: topBidder.equals(bot.publicKey),
    });
    try {
      if (d.pay) {
        const { ix } = await buildPay(prog, circle, c, bot.publicKey, d.pay, remainingDueMicro(c, bot.publicKey));
        await send([ix], [bot]);
      }
      if (d.bid && d.bid > topBid) {
        await send([await bidIx(prog, { player: bot.publicKey, circle, usdcMint: USDC_MINT(), amount: usd(d.bid), prevBidder: topBidder })], [bot]);
        topBid = d.bid;
        topBidder = bot.publicKey;
      } else if (d.raiseHand) {
        await send([await raiseHandIx(prog, bot.publicKey, circle)], [bot]);
      }
      log.push(`${bot.publicKey.toBase58().slice(0, 4)}: ${d.reason || "wait"}`);
    } catch (e) {
      log.push(`${bot.publicKey.toBase58().slice(0, 4)}: failed (${(e as Error).message.slice(0, 80)})`);
    }
  }
  return log;
}
