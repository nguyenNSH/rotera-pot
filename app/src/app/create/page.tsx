"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BN } from "@anchor-lang/core";
import { useWallet } from "@solana/wallet-adapter-react";
import { USDC_MINT, money, useProgram, useSend } from "@/lib/client";
import { circlePda, createCircleIx, joinIx, usd } from "@/lib/rotera";

const ROUND_OPTIONS = [1, 2, 5, 10, 15, 30, 60, 120];

export default function CreateRoom() {
  const router = useRouter();
  const { publicKey } = useWallet();
  const prog = useProgram();
  const send = useSend();
  const [name, setName] = useState("Degen pot");
  const [size, setSize] = useState(3);
  const [v, setV] = useState(5);
  const [r, setR] = useState(1);
  const [minutes, setMinutes] = useState(2);
  const [joinNow, setJoinNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deposit = (size - 1) * (v + r);
  const seats = useMemo(
    () =>
      Array.from({ length: size }, (_, i) => {
        const k = i + 1;
        const pot = (size - 1) * v + (k - 1) * r;
        const paid = (k - 1) * v + (size - k) * (v + r);
        return { k, pot, paid, pl: pot - paid };
      }),
    [size, v, r],
  );

  const valid = name.trim().length > 0 && name.length <= 32 && size >= 3 && size <= 12 && v > 0 && r >= 0;

  const create = async () => {
    if (!publicKey || !USDC_MINT) return;
    setBusy(true);
    setError(null);
    try {
      const id = new BN(Date.now());
      const ixs = [
        await createCircleIx(prog, {
          creator: publicKey,
          usdcMint: USDC_MINT,
          id,
          name: name.trim(),
          size,
          contribution: usd(v),
          interest: usd(r),
          roundSecs: minutes * 60,
        }),
      ];
      const circle = circlePda(publicKey, id);
      if (joinNow) ixs.push(await joinIx(prog, publicKey, circle, USDC_MINT));
      await send(ixs);
      router.push(`/room/${circle.toBase58()}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_1.1fr]">
      <div className="card space-y-4">
        <h1 className="text-2xl font-bold">Create a room</h1>
        <div>
          <label className="label" htmlFor="name">Room name</label>
          <input id="name" className="input" maxLength={32} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="size">Players (= rounds)</label>
            <input id="size" type="number" min={3} max={12} className="input" value={size} onChange={(e) => setSize(Math.min(12, Math.max(3, Number(e.target.value))))} />
          </div>
          <div>
            <label className="label" htmlFor="len">Round length</label>
            <select id="len" className="input" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {ROUND_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} minute${m > 1 ? "s" : ""}` : `${m / 60} hour${m > 60 ? "s" : ""}`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="v">Chip-in per round (V, USD)</label>
            <input id="v" type="number" min={0.1} step={0.1} className="input" value={v} onChange={(e) => setV(Math.max(0, Number(e.target.value)))} />
          </div>
          <div>
            <label className="label" htmlFor="r">Interest for takers (r, USD)</label>
            <input id="r" type="number" min={0} step={0.1} className="input" value={r} onChange={(e) => setR(Math.max(0, Number(e.target.value)))} />
          </div>
        </div>
        <div className="rounded-xl border border-line bg-panel2 p-3 text-sm">
          Each player locks a one-time deposit of{" "}
          <b className="text-accent">{money(deposit)}</b> USDC = ({size} − 1) × ({money(v)} + {money(r)}).
          <div className="mt-1 text-xs text-muted">It covers every round a player could owe. Unused deposit is returned at the end.</div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={joinNow} onChange={(e) => setJoinNow(e.target.checked)} />
          Take the first seat now (locks your deposit)
        </label>
        {!publicKey && <p className="text-sm text-muted">Connect a wallet to create a room.</p>}
        {publicKey && !USDC_MINT && <p className="text-sm text-bad">Devnet setup missing (no test USDC configured).</p>}
        {error && <p className="text-sm text-bad">{error}</p>}
        <button className="btn-primary w-full" disabled={!publicKey || !valid || busy || !USDC_MINT} onClick={create}>
          {busy ? "Creating…" : "Create room"}
        </button>
      </div>

      <div className="card">
        <h2 className="font-semibold">What each seat gets</h2>
        <p className="mt-1 text-xs text-muted">
          Before token prices move and before bid fees. Pot = (N − 1) × V + (k − 1) × r. Take early and you pay interest, take
          late and you collect it.
        </p>
        <table className="mt-3 w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1">Takes in round</th>
              <th>Pot</th>
              <th>Pays in total</th>
              <th className="text-right">Result</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {seats.map((s) => (
              <tr key={s.k} className="border-t border-line">
                <td className="py-1.5">{s.k}</td>
                <td>{money(s.pot)}</td>
                <td>{money(s.paid)}</td>
                <td className={`text-right ${s.pl > 0 ? "text-good" : s.pl < 0 ? "text-bad" : ""}`}>
                  {s.pl > 0 ? "+" : s.pl < 0 ? "−" : ""}
                  {money(Math.abs(s.pl))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
