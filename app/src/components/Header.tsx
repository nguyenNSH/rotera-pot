"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";

// The wallet button reads browser-only state, so render it on the client only.
const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false },
);

export default function Header() {
  const { publicKey } = useWallet();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const faucet = async () => {
    if (!publicKey) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await fetch("/api/faucet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: publicKey.toBase58() }),
      }).then((x) => x.json());
      setNote(r.error ? r.error : `Sent ${r.usdc} test USDC + $${r.tokenUsd} of each test token`);
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-lg font-black text-black">R</span>
          <span className="text-lg font-bold tracking-tight">
            Rotera <span className="text-accent">Pot</span>
          </span>
          <span className="chip hidden sm:inline-flex">devnet</span>
        </Link>
        <nav className="flex items-center gap-2">
          <Link href="/" className="btn hidden sm:inline-flex">
            Lobby
          </Link>
          <Link href="/create" className="btn">
            Create room
          </Link>
          {publicKey && (
            <button className="btn" onClick={faucet} disabled={busy} title="Get test USDC and test tokens">
              {busy ? "Sending…" : "Get test tokens"}
            </button>
          )}
          <WalletMultiButton />
        </nav>
      </div>
      {note && (
        <div className="mx-auto max-w-6xl px-4 pb-2 text-xs text-muted" role="status">
          {note}
        </div>
      )}
    </header>
  );
}
