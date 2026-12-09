"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import TokenChart from "@/components/TokenChart";
import { GAME_TOKENS } from "@/lib/tokens";
import {
  USDC_MINT,
  explorer,
  fmtClock,
  loadPot,
  money,
  short,
  useCountdown,
  useMarket,
  useProgram,
  useSend,
  type PotItem,
} from "@/lib/client";
import { bidIx, claimIx, fromUsd, joinIx, leaveIx, raiseHandIx, roundPda, usd, withdrawIx } from "@/lib/rotera";

type Circle = Awaited<ReturnType<ReturnType<typeof useProgram>["account"]["circle"]["fetch"]>>;
type Round = Awaited<ReturnType<ReturnType<typeof useProgram>["account"]["round"]["fetch"]>>;

export default function RoomPage() {
  const { id } = useParams<{ id: string }>();
  const circleKey = useMemo(() => {
    try {
      return new PublicKey(id);
    } catch {
      return null;
    }
  }, [id]);
  const { connection } = useConnection();
  const wallet = useWallet();
  const me = wallet.publicKey;
  const prog = useProgram();
  const send = useSend();
  const { priceOf, market } = useMarket();

  const [c, setC] = useState<Circle | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pot, setPot] = useState<PotItem[]>([]);
  const [rounds, setRounds] = useState<(Round | null)[]>([]);
  const [myBags, setMyBags] = useState<{ round: number; items: PotItem[] }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; sig?: string; bad?: boolean } | null>(null);
  const [payToken, setPayToken] = useState("WIF");
  const [bidAmount, setBidAmount] = useState("");
  const [chartToken, setChartToken] = useState<string | null>(null);
  const [crankNote, setCrankNote] = useState<string | null>(null);
  const [botSet, setBotSet] = useState<Set<string>>(new Set());
  const [botLog, setBotLog] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    if (!circleKey) return;
    try {
      const circle = await prog.account.circle.fetch(circleKey);
      setC(circle);
      setLoadError(null);
      if (circle.round > 0) {
        try {
          setPot(await loadPot(connection, circleKey, circle.round, priceOf));
        } catch {
          // keep the last pot on a throttled read; the next poll retries
        }
      }
      const last = circle.status === 2 ? circle.size : circle.round - 1;
      if (last > 0) {
        const keys = Array.from({ length: last }, (_, i) => roundPda(circleKey, i + 1));
        const rs = (await prog.account.round.fetchMultiple(keys)) as (Round | null)[];
        setRounds(rs);
        if (me) {
          const mine: { round: number; items: PotItem[] }[] = [];
          for (const r of rs) {
            if (r && r.taker.equals(me)) {
              const items = await loadPot(connection, circleKey, r.index, priceOf);
              if (items.length) mine.push({ round: r.index, items });
            }
          }
          setMyBags(mine);
        }
      } else {
        setRounds([]);
        setMyBags([]);
      }
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [circleKey, prog, connection, priceOf, me]);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const t = setInterval(refresh, 4_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [refresh]);

  const secondsLeft = useCountdown(c ? c.roundEnd.toNumber() : 0);

  // While a room is live, keep it moving: practice bots play during the round, and when the round is over
  // the server closes and settles it (anyone could do this on-chain; the server saves players the hassle).
  const active = c?.status === 1;
  const ended = active && secondsLeft === 0;
  const roundNo = c?.round ?? 0;
  useEffect(() => {
    if (!active || !circleKey) return;
    let alive = true;
    const tick = async () => {
      try {
        const r = await fetch("/api/crank", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ circle: circleKey.toBase58() }),
        }).then((x) => x.json());
        if (!alive) return;
        if (r.bots?.length) setBotLog((log) => [...r.bots.map((b: string) => `Round ${roundNo} · ${b}`), ...log].slice(0, 12));
        setCrankNote(
          r.status === "settled"
            ? `Round ${r.round} settled`
            : r.status === "draw-requested" || r.status === "waiting-draw-slot"
              ? "Drawing the taker from a future Solana block…"
              : r.error ?? null,
        );
        if (r.status === "settled") refresh();
      } catch {
        /* retry on next tick */
      }
    };
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, ended ? 3_000 : 5_000);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(t);
    };
  }, [active, ended, roundNo, circleKey, refresh]);

  // Which seats are practice bots.
  useEffect(() => {
    if (!circleKey) return;
    fetch(`/api/bots?circle=${circleKey.toBase58()}`)
      .then((x) => x.json())
      .then((r) => setBotSet(new Set(r.bots ?? [])))
      .catch(() => {});
  }, [circleKey]);

  const members = c ? c.members.slice(0, c.joined) : [];
  const myIndex = me ? members.findIndex((m) => m.wallet.equals(me)) : -1;
  const mine = myIndex >= 0 ? members[myIndex] : null;
  const potUsd = pot.reduce((s, x) => s + x.usd, 0);
  const V = c ? fromUsd(c.contribution) : 0;
  const R = c ? fromUsd(c.interest) : 0;
  const due = mine ? (mine.takenRound !== 0 ? V + R : V) : 0;
  const paidNow = mine && c && mine.paidRound === c.round ? fromUsd(mine.paidUsd) : 0;
  const leftToPay = Math.max(due - paidNow, 0);
  const topBid = c ? fromUsd(c.topBid) : 0;
  const isLive = c?.status === 1;
  const roundOpen = isLive && secondsLeft > 0 && c?.drawSlot.toNumber() === 0;

  const biggest = [...pot].filter((p) => p.symbol !== "USDC").sort((a, b) => b.usd - a.usd)[0]?.symbol ?? null;
  const shownChart = chartToken ?? biggest;

  const run = async (label: string, fn: () => Promise<string>) => {
    setBusy(label);
    setMsg(null);
    try {
      const sig = await fn();
      setMsg({ text: `${label}: done`, sig });
      await refresh();
    } catch (e) {
      setMsg({ text: `${label}: ${(e as Error).message}`, bad: true });
    } finally {
      setBusy(null);
    }
  };

  const join = () => run("Join", async () => send([await joinIx(prog, me!, circleKey!, USDC_MINT!)]));
  const leave = () => run("Leave", async () => send([await leaveIx(prog, me!, circleKey!, USDC_MINT!)]));
  const raiseHand = () => run("Raise hand", async () => send([await raiseHandIx(prog, me!, circleKey!)]));
  const bid = () =>
    run("Bid", async () => {
      const amt = Number(bidAmount);
      if (!(amt > topBid)) throw new Error(`Bid must be above ${money(topBid)}`);
      return send([await bidIx(prog, { player: me!, circle: circleKey!, usdcMint: USDC_MINT!, amount: usd(amt), prevBidder: c!.topBidder })]);
    });
  const pay = () =>
    run(`Chip in with ${payToken}`, async () => {
      const r = await fetch("/api/pay-tx", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ circle: circleKey!.toBase58(), player: me!.toBase58(), symbol: payToken }),
      }).then((x) => x.json());
      if (r.error) throw new Error(r.error);
      const tx = Transaction.from(Uint8Array.from(atob(r.tx), (ch) => ch.charCodeAt(0)));
      if (!wallet.signTransaction) throw new Error("Wallet cannot sign");
      const signed = await wallet.signTransaction(tx);
      const sig = await connection.sendRawTransaction(signed.serialize());
      await connection.confirmTransaction(sig, "confirmed");
      return sig;
    });
  const claim = (round: number, items: PotItem[]) =>
    run(`Claim round ${round}`, async () =>
      send(await Promise.all(items.map((it) => claimIx(prog, { taker: me!, circle: circleKey!, roundIndex: round, mint: new PublicKey(it.mint) })))),
    );
  const withdraw = () => run("Withdraw", async () => send([await withdrawIx(prog, me!, circleKey!, USDC_MINT!)]));
  const fillBots = async () => {
    setBusy("Bots");
    setMsg(null);
    try {
      const r = await fetch("/api/bots", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ circle: circleKey!.toBase58() }),
      }).then((x) => x.json());
      if (r.error) throw new Error(r.error);
      setMsg({ text: `${r.joined.length} practice bot${r.joined.length === 1 ? "" : "s"} joined. The game has started.` });
      await refresh();
    } catch (e) {
      setMsg({ text: `Bots: ${(e as Error).message}`, bad: true });
    } finally {
      setBusy(null);
    }
  };
  const botCount = members.filter((m) => botSet.has(m.wallet.toBase58())).length;

  if (!circleKey) return <p className="text-bad">Invalid room address.</p>;
  if (!c) return <p className="text-muted">{loadError ? `Could not load room: ${loadError}` : "Loading room…"}</p>;

  const statusLabel = c.status === 0 ? `Waiting for players ${c.joined}/${c.size}` : c.status === 1 ? `Round ${c.round} of ${c.size}` : "Finished";
  const shareText = (bagUsd: number) =>
    encodeURIComponent(`I just took a ${money(bagUsd)} bag on Rotera Pot, a PvP pot game built on rotating savings circle rules. Prices by @coingecko_api, on @solana devnet.`);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-2 flex flex-wrap gap-2">
            <span className="chip">{statusLabel}</span>
            {botCount > 0 && <span className="chip border-accent2/50 text-accent2">Practice room · {botCount} bot{botCount === 1 ? "" : "s"}</span>}
          </div>
          <h1 className="text-2xl font-bold">{c.name}</h1>
          <p className="text-xs text-muted">
            V {money(V)} · r {money(R)} · deposit {money(fromUsd(c.depositEach))} ·{" "}
            {c.roundSecs >= 60 ? `${Math.round(c.roundSecs / 60)} min` : `${c.roundSecs}s`} rounds · room {short(circleKey.toBase58())}
          </p>
        </div>
        {isLive && (
          <div className="text-right">
            <div className="text-xs uppercase text-muted">Round ends in</div>
            <div className={`font-mono text-4xl font-black ${secondsLeft <= 30 ? "text-accent2" : "text-accent"}`}>{fmtClock(secondsLeft)}</div>
            {secondsLeft === 0 && <div className="text-xs text-muted">{crankNote ?? "Settling…"}</div>}
          </div>
        )}
      </div>

      {msg && (
        <div className={`card py-3 text-sm ${msg.bad ? "border-bad/60 text-bad" : "border-good/50"}`}>
          {msg.text}{" "}
          {msg.sig && (
            <a className="underline" href={explorer(msg.sig)} target="_blank" rel="noreferrer">
              view transaction
            </a>
          )}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          {c.status !== 0 && (
            <div className="card">
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-xs uppercase text-muted">{isLive ? "Pot this round (live)" : "Last pot"}</div>
                  <div className="font-mono text-3xl font-black">{money(potUsd)}</div>
                </div>
                {isLive && topBid > 0 && (
                  <div className="text-right">
                    <div className="text-xs uppercase text-muted">Top bid</div>
                    <div className="font-mono text-xl text-accent2">{money(topBid)}</div>
                    <div className="text-xs text-muted">{short(c.topBidder.toBase58())}</div>
                  </div>
                )}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {pot.map((p) => (
                  <button
                    key={p.mint}
                    onClick={() => setChartToken(p.symbol === "USDC" ? null : p.symbol)}
                    className={`rounded-xl border px-3 py-2 text-left text-sm ${shownChart === p.symbol ? "border-accent" : "border-line"} bg-panel2`}
                  >
                    <div className="font-semibold">{p.symbol}</div>
                    <div className="font-mono text-xs text-muted">
                      {p.amount.toLocaleString("en-US", { maximumFractionDigits: 4 })} · {money(p.usd)}
                    </div>
                  </button>
                ))}
                {pot.length === 0 && <p className="text-sm text-muted">Nobody has chipped in yet this round.</p>}
              </div>
              {shownChart && shownChart !== "USDC" && (
                <div className="mt-5">
                  <TokenChart symbol={shownChart} />
                </div>
              )}
            </div>
          )}

          <div className="card">
            <h2 className="mb-3 font-semibold">Players</h2>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="py-1">Player</th>
                  <th>Status</th>
                  <th>This round</th>
                  <th className="text-right">Deposit left</th>
                  <th className="text-right">Bid fees</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => {
                  const took = m.takenRound !== 0;
                  const owes = took ? V + R : V;
                  const paid = m.paidRound === c.round ? fromUsd(m.paidUsd) : 0;
                  return (
                    <tr key={m.wallet.toBase58()} className="border-t border-line">
                      <td className="py-1.5 font-mono">
                        {short(m.wallet.toBase58())}
                        {me && m.wallet.equals(me) && <span className="ml-1 text-accent">(you)</span>}
                        {botSet.has(m.wallet.toBase58()) && <span className="ml-1 text-accent2">🤖 bot</span>}
                      </td>
                      <td>{took ? `took round ${m.takenRound}` : m.handRound === c.round && isLive ? "✋ wants it" : "waiting"}</td>
                      <td className="font-mono text-xs">{isLive ? (paid >= owes - 1e-6 ? <span className="text-good">paid {money(paid)}</span> : `${money(paid)} / ${money(owes)}`) : "—"}</td>
                      <td className="text-right font-mono">{money(fromUsd(m.deposit))}</td>
                      <td className="text-right font-mono">{money(fromUsd(m.credit))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {c.status === 0 && (
              <p className="mt-2 text-xs text-muted">
                {c.size - c.joined} seat{c.size - c.joined === 1 ? "" : "s"} left. The game starts when all {c.size} seats are taken. Testing alone?
                Switch to another account in your wallet and open this page again.
              </p>
            )}
          </div>

          {botLog.length > 0 && (
            <div className="card">
              <h2 className="mb-2 font-semibold">Bot moves</h2>
              <ul className="space-y-1 font-mono text-xs text-muted">
                {botLog.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          )}

          {rounds.length > 0 && (
            <div className="card">
              <h2 className="mb-3 font-semibold">History</h2>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1">Round</th>
                    <th>Taker</th>
                    <th>How</th>
                    <th className="text-right">Pot (value when paid in)</th>
                  </tr>
                </thead>
                <tbody>
                  {rounds.map(
                    (r) =>
                      r && (
                        <tr key={r.index} className="border-t border-line">
                          <td className="py-1.5">{r.index}</td>
                          <td className="font-mono">
                            {short(r.taker.toBase58())}
                            {me && r.taker.equals(me) && <span className="ml-1 text-accent">(you)</span>}
                          </td>
                          <td>
                            {fromUsd(r.winningBid) > 0
                              ? `bid ${money(fromUsd(r.winningBid))}`
                              : members.find((m) => m.wallet.equals(r.taker))?.handRound === r.index
                                ? "raised hand"
                                : "random draw"}
                          </td>
                          <td className="text-right font-mono">{money(fromUsd(r.potUsd))}</td>
                        </tr>
                      ),
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-5">
          {!me && (
            <div className="card text-sm text-muted">
              Connect a wallet to play. No wallet? <b>Select Wallet</b> → <b>Burner Wallet</b> plays instantly on devnet.
            </div>
          )}

          {me && c.status === 0 && myIndex < 0 && (
            <div className="card space-y-3">
              <h2 className="font-semibold">Take a seat</h2>
              <p className="text-sm text-muted">
                Locks {money(fromUsd(c.depositEach))} test USDC. No test USDC? Use <b>Get test tokens</b> at the top.
              </p>
              <button className="btn-primary w-full" disabled={!!busy} onClick={join}>
                {busy === "Join" ? "Joining…" : `Join for ${money(fromUsd(c.depositEach))}`}
              </button>
            </div>
          )}
          {me && c.status === 0 && myIndex >= 0 && (
            <div className="card space-y-3">
              <h2 className="font-semibold">You are in</h2>
              <p className="text-sm text-muted">Share this page with friends to fill the room, or practise against bots now.</p>
              <button className="btn-pink w-full" disabled={!!busy} onClick={fillBots}>
                {busy === "Bots" ? "Bots are joining… (about 20 s)" : `🤖 Fill ${c.size - c.joined} empty seat${c.size - c.joined === 1 ? "" : "s"} with bots`}
              </button>
              <p className="text-[11px] text-muted">Bots read CoinGecko: they pay with their weakest token and bid when the pot is pumping.</p>
              <button className="btn w-full" disabled={!!busy} onClick={leave}>
                Leave and get my deposit back
              </button>
            </div>
          )}

          {me && isLive && mine && (
            <div className="card space-y-4">
              <div>
                <h2 className="font-semibold">Chip in</h2>
                <p className="text-sm text-muted">
                  You owe {money(due)} this round{mine.takenRound !== 0 ? " (V + r, you already took a pot)" : ""}. Paid {money(paidNow)}.
                  {leftToPay > 0 ? " Unpaid dues come out of your deposit when the round ends." : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <select className="input" value={payToken} onChange={(e) => setPayToken(e.target.value)} aria-label="Token to pay with">
                  {GAME_TOKENS.map((t) => {
                    const m = market.find((x) => x.symbol === t.symbol);
                    return (
                      <option key={t.symbol} value={t.symbol}>
                        {t.symbol}
                        {m ? ` · ${m.priceUsd < 0.01 ? m.priceUsd.toPrecision(3) : m.priceUsd.toFixed(4)} USD` : ""}
                      </option>
                    );
                  })}
                </select>
                <button className="btn-primary shrink-0" disabled={!roundOpen || leftToPay <= 0 || !!busy} onClick={pay}>
                  {leftToPay > 0 ? `Pay ${money(leftToPay)}` : "Paid"}
                </button>
              </div>
              <p className="text-[11px] text-muted">Token amount is set from the live CoinGecko price when you click.</p>

              {mine.takenRound === 0 && (
                <div className="space-y-2 border-t border-line pt-4">
                  <h2 className="font-semibold">Want this pot?</h2>
                  <div className="flex gap-2">
                    <input
                      className="input"
                      type="number"
                      min={0}
                      step={0.1}
                      placeholder={`Bid above ${money(topBid)}`}
                      value={bidAmount}
                      onChange={(e) => setBidAmount(e.target.value)}
                      aria-label="Bid in USDC"
                    />
                    <button className="btn-pink shrink-0" disabled={!roundOpen || !!busy} onClick={bid}>
                      Bid
                    </button>
                  </div>
                  <p className="text-[11px] text-muted">Public bid in USDC. If you are outbid you get it back at once. The winning bid is split among players still waiting.</p>
                  <button className="btn w-full" disabled={!roundOpen || mine.handRound === c.round || !!busy} onClick={raiseHand}>
                    {mine.handRound === c.round ? "✋ Hand raised" : "✋ Raise hand (free, used if nobody bids)"}
                  </button>
                </div>
              )}
            </div>
          )}

          {me &&
            myBags.map((b) => {
              const bagUsd = b.items.reduce((s, x) => s + x.usd, 0);
              return (
                <div key={b.round} className="card space-y-3 border-accent/60">
                  <h2 className="font-semibold">Your bag from round {b.round}</h2>
                  <div className="font-mono text-2xl font-black text-accent">{money(bagUsd)}</div>
                  <ul className="text-sm text-muted">
                    {b.items.map((it) => (
                      <li key={it.mint}>
                        {it.amount.toLocaleString("en-US", { maximumFractionDigits: 4 })} {it.symbol} · {money(it.usd)}
                      </li>
                    ))}
                  </ul>
                  <button className="btn-primary w-full" disabled={!!busy} onClick={() => claim(b.round, b.items)}>
                    Claim to my wallet
                  </button>
                  <a className="btn w-full" target="_blank" rel="noreferrer" href={`https://twitter.com/intent/tweet?text=${shareText(bagUsd)}`}>
                    Share on X
                  </a>
                </div>
              );
            })}

          {me && c.status === 2 && mine && !mine.withdrawn && (
            <div className="card space-y-3">
              <h2 className="font-semibold">Game over</h2>
              <p className="text-sm text-muted">
                Take back what is left of your deposit plus bid fees you earned: {money(fromUsd(mine.deposit) + fromUsd(mine.credit))}.
              </p>
              <button className="btn-primary w-full" disabled={!!busy} onClick={withdraw}>
                Withdraw
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
