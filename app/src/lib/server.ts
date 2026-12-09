// Server-only helpers: RPC connection, the server key (price authority, test-token faucet, round cranker).
import "server-only";
import bs58 from "bs58";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import devnet from "./devnet.json";

export const RPC = process.env.SOLANA_RPC_URL || devnet.rpc;
export const connection = new Connection(RPC, "confirmed");

let cached: Keypair | null = null;
/** SERVER_SECRET is a base58 secret key, kept in .env.local (never committed). */
export function serverKeypair(): Keypair {
  if (cached) return cached;
  const s = process.env.SERVER_SECRET?.trim();
  if (!s) throw new Error("SERVER_SECRET is not set");
  cached = Keypair.fromSecretKey(bs58.decode(s));
  return cached;
}

export const USDC_MINT = () => new PublicKey(devnet.usdcMint);
export const mintFor = (symbol: string) => {
  const m = (devnet.mints as Record<string, string>)[symbol];
  return m ? new PublicKey(m) : null;
};
export const symbolForMint = (mint: string) =>
  Object.entries(devnet.mints as Record<string, string>).find(([, m]) => m === mint)?.[0] ?? null;
