// Shared client for the Rotera Pot Solana program (used by the web app, API routes and scripts).
import { AnchorProvider, BN, Program, type Wallet } from "@anchor-lang/core";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import idl from "./idl/rotera_pot.json";
import type { RoteraPot } from "./idl/rotera_pot";

export const PROGRAM_ID = new PublicKey(idl.address);
export const SLOT_HASHES = new PublicKey("SysvarS1otHashes111111111111111111111111111");

export const STATUS = { OPEN: 0, ACTIVE: 1, FINISHED: 2 } as const;
/** USD amounts on-chain use 6 decimals, like USDC. */
export const USD_DECIMALS = 6;
export const usd = (x: number) => new BN(Math.round(x * 10 ** USD_DECIMALS));
export const fromUsd = (x: BN | number | bigint) => Number(x.toString()) / 10 ** USD_DECIMALS;

/** A read-only wallet for building instructions without signing. */
class ReadOnlyWallet implements Wallet {
  constructor(public publicKey: PublicKey) {}
  get payer(): Keypair {
    throw new Error("read-only wallet");
  }
  async signTransaction<T>(tx: T): Promise<T> {
    return tx;
  }
  async signAllTransactions<T>(txs: T[]): Promise<T[]> {
    return txs;
  }
}

export type SigningWallet = Pick<Wallet, "publicKey" | "signTransaction" | "signAllTransactions">;

export function getProgram(connection: Connection, wallet?: SigningWallet): Program<RoteraPot> {
  const w = (wallet ?? new ReadOnlyWallet(PublicKey.default)) as Wallet;
  const provider = new AnchorProvider(connection, w, { commitment: "confirmed" });
  return new Program<RoteraPot>(idl as RoteraPot, provider);
}

// ----------------------------------------------------------------------------------------------
// Addresses
// ----------------------------------------------------------------------------------------------

export const configPda = () => PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID)[0];

export const circlePda = (creator: PublicKey, id: BN | number) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from("circle"), creator.toBuffer(), new BN(id).toArrayLike(Buffer, "le", 8)],
    PROGRAM_ID,
  )[0];

export const roundPda = (circle: PublicKey, index: number) =>
  PublicKey.findProgramAddressSync([Buffer.from("round"), circle.toBuffer(), Buffer.from([index])], PROGRAM_ID)[0];

export const ata = (owner: PublicKey, mint: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);

// ----------------------------------------------------------------------------------------------
// Instructions
// ----------------------------------------------------------------------------------------------

export async function initConfigIx(p: Program<RoteraPot>, admin: PublicKey, usdcMint: PublicKey, priceAuthority: PublicKey) {
  return p.methods
    .initConfig(priceAuthority)
    .accountsStrict({ admin, config: configPda(), usdcMint, systemProgram: SystemProgram.programId })
    .instruction();
}

export async function createCircleIx(
  p: Program<RoteraPot>,
  a: {
    creator: PublicKey;
    usdcMint: PublicKey;
    id: BN;
    name: string;
    size: number;
    contribution: BN;
    interest: BN;
    roundSecs: number;
  },
) {
  const circle = circlePda(a.creator, a.id);
  return p.methods
    .createCircle(a.id, a.name, a.size, a.contribution, a.interest, a.roundSecs)
    .accountsStrict({
      creator: a.creator,
      config: configPda(),
      circle,
      usdcMint: a.usdcMint,
      vault: ata(circle, a.usdcMint),
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function joinIx(p: Program<RoteraPot>, player: PublicKey, circle: PublicKey, usdcMint: PublicKey) {
  return p.methods
    .joinCircle()
    .accountsStrict({
      player,
      circle,
      usdcMint,
      playerUsdc: ata(player, usdcMint),
      vault: ata(circle, usdcMint),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function leaveIx(p: Program<RoteraPot>, player: PublicKey, circle: PublicKey, usdcMint: PublicKey) {
  return p.methods
    .leaveCircle()
    .accountsStrict({
      player,
      circle,
      usdcMint,
      playerUsdc: ata(player, usdcMint),
      vault: ata(circle, usdcMint),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function payIx(
  p: Program<RoteraPot>,
  a: {
    player: PublicKey;
    priceAuthority: PublicKey;
    circle: PublicKey;
    roundIndex: number;
    mint: PublicKey;
    amount: BN;
    usdValue: BN;
  },
) {
  const round = roundPda(a.circle, a.roundIndex);
  return p.methods
    .pay(a.roundIndex, a.amount, a.usdValue)
    .accountsStrict({
      player: a.player,
      config: configPda(),
      priceAuthority: a.priceAuthority,
      circle: a.circle,
      round,
      mint: a.mint,
      playerToken: ata(a.player, a.mint),
      roundVault: ata(round, a.mint),
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function raiseHandIx(p: Program<RoteraPot>, player: PublicKey, circle: PublicKey) {
  return p.methods.raiseHand().accountsStrict({ player, circle }).instruction();
}

export async function bidIx(
  p: Program<RoteraPot>,
  a: { player: PublicKey; circle: PublicKey; usdcMint: PublicKey; amount: BN; prevBidder: PublicKey | null },
) {
  const hasOther = a.prevBidder && !a.prevBidder.equals(PublicKey.default) && !a.prevBidder.equals(a.player);
  return p.methods
    .bid(a.amount)
    .accountsStrict({
      player: a.player,
      circle: a.circle,
      usdcMint: a.usdcMint,
      playerUsdc: ata(a.player, a.usdcMint),
      vault: ata(a.circle, a.usdcMint),
      prevBidderUsdc: hasOther ? ata(a.prevBidder!, a.usdcMint) : null,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function requestDrawIx(p: Program<RoteraPot>, cranker: PublicKey, circle: PublicKey) {
  return p.methods.requestDraw().accountsStrict({ cranker, circle }).instruction();
}

export async function settleIx(
  p: Program<RoteraPot>,
  a: { cranker: PublicKey; circle: PublicKey; usdcMint: PublicKey; roundIndex: number },
) {
  const round = roundPda(a.circle, a.roundIndex);
  return p.methods
    .settle(a.roundIndex)
    .accountsStrict({
      cranker: a.cranker,
      circle: a.circle,
      round,
      usdcMint: a.usdcMint,
      vault: ata(a.circle, a.usdcMint),
      roundUsdcVault: ata(round, a.usdcMint),
      slotHashes: SLOT_HASHES,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function claimIx(
  p: Program<RoteraPot>,
  a: { taker: PublicKey; circle: PublicKey; roundIndex: number; mint: PublicKey },
) {
  const round = roundPda(a.circle, a.roundIndex);
  return p.methods
    .claim(a.roundIndex)
    .accountsStrict({
      taker: a.taker,
      circle: a.circle,
      round,
      mint: a.mint,
      roundVault: ata(round, a.mint),
      takerToken: ata(a.taker, a.mint),
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function withdrawIx(p: Program<RoteraPot>, player: PublicKey, circle: PublicKey, usdcMint: PublicKey) {
  return p.methods
    .withdraw()
    .accountsStrict({
      player,
      circle,
      usdcMint,
      playerUsdc: ata(player, usdcMint),
      vault: ata(circle, usdcMint),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export type Ix = TransactionInstruction;
