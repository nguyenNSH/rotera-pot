"use client";
// Browser-side hooks and helpers.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { ata, getProgram, roundPda } from "./rotera";
import devnet from "./devnet.json";

export const USDC_MINT = devnet.usdcMint ? new PublicKey(devnet.usdcMint) : null;
export const MINT_TO_SYMBOL: Record<string, string> = Object.fromEntries(
  Object.entries(devnet.mints as Record<string, string>).map(([s, m]) => [m, s]),
);
if (devnet.usdcMint) MINT_TO_SYMBOL[devnet.usdcMint] = "USDC";

export const short = (s: string, n = 4) => (s.length > 2 * n + 3 ? `${s.slice(0, n)}…${s.slice(-n)}` : s);
export const money = (x: number, d = 2) =>
  `$${x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
export const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

export function useProgram() {
  const { connection } = useConnection();
  const wallet = useWallet();
  return useMemo(() => {
    const w = wallet.publicKey && wallet.signTransaction ? (wallet as unknown as AnchorWallet) : undefined;
    return getProgram(connection, w);
  }, [connection, wallet]);
}

/** Sign and send a list of instructions with the connected wallet. */
export function useSend() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  return useCallback(
    async (ixs: TransactionInstruction[] | Transaction) => {
      if (!publicKey) throw new Error("Connect a wallet first");
      const tx = ixs instanceof Transaction ? ixs : new Transaction().add(...ixs);
      if (!(ixs instanceof Transaction)) {
        const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
        tx.recentBlockhash = blockhash;
        tx.lastValidBlockHeight = lastValidBlockHeight;
        tx.feePayer = publicKey;
      }
      const sig = await sendTransaction(tx, connection, { skipPreflight: false });
      await connection.confirmTransaction(
        { signature: sig, blockhash: tx.recentBlockhash!, lastValidBlockHeight: tx.lastValidBlockHeight! },
        "confirmed",
      );
      return sig;
    },
    [connection, publicKey, sendTransaction],
  );
}

export type Market = {
  symbol: string;
  name: string;
  priceUsd: number;
  change24h: number | null;
  liquidityUsd: number;
  depth2pctUsd: number;
  volume24h: number;
  eligible: boolean;
  color: string;
};

/** CoinGecko prices for the game tokens, refreshed every 20 s. */
export function useMarket() {
  const [market, setMarket] = useState<Market[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/market").then((x) => x.json());
        if (!alive) return;
        if (r.error) setError(r.error);
        else {
          setMarket(r.tokens);
          setError(null);
        }
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    };
    load();
    const t = setInterval(load, 20_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  const priceOf = useCallback(
    (symbol: string) => (symbol === "USDC" ? 1 : market.find((m) => m.symbol === symbol)?.priceUsd ?? 0),
    [market],
  );
  return { market, priceOf, error };
}

export type PotItem = { mint: string; symbol: string; amount: number; usd: number };

/** Tokens currently sitting in a round's pot. */
export async function loadPot(
  connection: ReturnType<typeof useConnection>["connection"],
  circle: PublicKey,
  round: number,
  priceOf: (s: string) => number,
): Promise<PotItem[]> {
  // The pot's vaults are the round PDA's token accounts, one per mint, at known addresses:
  // read them all in one light call (the public devnet RPC throttles owner-wide token scans).
  const owner = roundPda(circle, round);
  const mints = Object.keys(MINT_TO_SYMBOL);
  const res = await connection.getMultipleParsedAccounts(
    mints.map((m) => ata(owner, new PublicKey(m))),
    { commitment: "confirmed" },
  );
  return res.value
    .map((acc, i) => {
      const data = acc?.data;
      if (!data || !("parsed" in data)) return null;
      const amount = (data.parsed.info.tokenAmount?.uiAmount as number | null) ?? 0;
      const symbol = MINT_TO_SYMBOL[mints[i]];
      return { mint: mints[i], symbol, amount, usd: amount * priceOf(symbol) };
    })
    .filter((x): x is PotItem => !!x && x.amount > 0);
}

/** Seconds left until `end` (unix seconds), ticking every second. */
export function useCountdown(end: number) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  return Math.max(end - now, 0);
}

export const fmtClock = (s: number) => {
  const m = Math.floor(s / 60);
  const ss = s % 60;
  return `${m}:${ss.toString().padStart(2, "0")}`;
};
