// Server-only: turn "pay $X with TOKEN" into a CoinGecko-priced pay instruction co-signed by the price authority.
import "server-only";
import { BN } from "@anchor-lang/core";
import { PublicKey } from "@solana/web3.js";
import { getPrice } from "./coingecko";
import { bySymbol } from "./tokens";
import { mintFor, serverKeypair } from "./server";
import { payIx } from "./rotera";
import type { getProgram } from "./rotera";

type Prog = ReturnType<typeof getProgram>;
type CircleData = Awaited<ReturnType<Prog["account"]["circle"]["fetch"]>>;

/** USD (6 decimals) a player still owes in the current round. */
export function remainingDueMicro(c: CircleData, player: PublicKey): number {
  const me = c.members.slice(0, c.joined).find((m) => m.wallet.equals(player));
  if (!me) throw new Error("You are not in this room");
  const due = (me.takenRound !== 0 ? c.contribution.add(c.interest) : c.contribution).toNumber();
  const paid = me.paidRound === c.round ? me.paidUsd.toNumber() : 0;
  return Math.max(due - paid, 0);
}

export async function buildPay(prog: Prog, circle: PublicKey, c: CircleData, player: PublicKey, symbol: string, usdMicro: number) {
  const token = bySymbol(symbol);
  const mint = mintFor(symbol);
  if (!token || !mint) throw new Error("Token not allowed");
  const price = await getPrice(token);
  // A hair above the USD value so rounding never leaves the payment short.
  const raw = Math.ceil(((usdMicro / 1e6) * 1.0001 * 10 ** token.decimals) / price);
  const ix = await payIx(prog, {
    player,
    priceAuthority: serverKeypair().publicKey,
    circle,
    roundIndex: c.round,
    mint,
    amount: new BN(raw.toString()),
    usdValue: new BN(usdMicro),
  });
  return { ix, raw, price, token };
}
