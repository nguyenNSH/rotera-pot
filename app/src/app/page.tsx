"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { money, short, useMarket } from "@/lib/client";

type Room = {
  address: string;
  name: string;
  size: number;
  joined: number;
  status: number;
  round: number;
  roundEnd: number;
  roundSecs: number;
  contribution: number;
  interest: number;
  deposit: number;
  topBid: number;
};

const STATUS_LABEL = ["Waiting for players", "Live", "Finished"];

export default function Lobby() {
  const { market, error } = useMarket();
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/rooms").then((x) => x.json());
        if (!alive) return;
        if (r.error) setRoomError(r.error);
        else {
          setRooms(r.rooms);
          setRoomError(null);
        }
      } catch (e) {
        if (alive) setRoomError((e as Error).message);
      }
    };
    load();
    const t = setInterval(load, 8_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  return (
    <div className="space-y-8">
      <section className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
        <div className="card">
          <p className="chip mb-3">PvP · rotating savings circle · Solana</p>
          <h1 className="text-3xl font-black leading-tight sm:text-4xl">
            Chip in every round.
            <br />
            <span className="text-accent">Take the pot</span> when it pumps.
          </h1>
          <p className="mt-3 text-muted">
            Rotera Pot turns the rotating savings circle (tanda, susu, ajo) that people already play with friends
            into a fast PvP game. The pot is a bag of tokens, live-priced by CoinGecko. Watch its charts, bid USDC to take it first, or
            wait and collect the interest early takers pay.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/create" className="btn-primary">
              Create a room
            </Link>
            <a href="#rooms" className="btn">
              Join a room
            </a>
          </div>
          <p className="mt-3 text-xs text-muted">
            No wallet? Click <b>Select Wallet</b> → <b>Burner Wallet</b> to play instantly on devnet, then <b>Get test tokens</b>.
          </p>
        </div>
        <div className="card space-y-3 text-sm">
          <h2 className="font-semibold">How a round works</h2>
          {[
            ["1", "Lock one deposit", "(N − 1) × (V + r) in USDC. It covers every round you could owe, so nobody can run off."],
            ["2", "Chip in", "Pay V each round in any listed token, priced live by CoinGecko. Already took a pot? Pay V + r."],
            ["3", "Bid or raise a hand", "Highest USDC bid takes the pot; the bid is split among players still waiting. No bids: a hand-raiser or a random draw."],
            ["4", "Take the bag", "The taker gets exactly the tokens in the pot. Pump or dump, it's yours."],
          ].map(([n, t, d]) => (
            <div key={n} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-panel2 text-xs font-bold text-accent">{n}</span>
              <div>
                <div className="font-medium">{t}</div>
                <div className="text-muted">{d}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-lg font-semibold">Tokens you can chip in</h2>
          <span className="text-xs text-muted">Live from CoinGecko · pool liquidity ≥ $400k</span>
        </div>
        {error && <p className="text-sm text-bad">Market data unavailable: {error}</p>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {market.map((m) => (
            <div key={m.symbol} className="card p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold" style={{ color: m.color }}>
                  {m.symbol}
                </span>
                {m.change24h !== null && (
                  <span className={`text-xs ${m.change24h >= 0 ? "text-good" : "text-bad"}`}>
                    {m.change24h >= 0 ? "+" : ""}
                    {m.change24h.toFixed(1)}%
                  </span>
                )}
              </div>
              <div className="mt-1 font-mono text-sm">{m.priceUsd < 0.01 ? `$${m.priceUsd.toPrecision(3)}` : money(m.priceUsd, m.priceUsd < 1 ? 4 : 2)}</div>
              <div className="mt-1 text-[11px] text-muted">
                Liquidity {money(m.liquidityUsd / 1e6, 1)}M · ±2% depth ≈ {money(m.depth2pctUsd, 0)}
              </div>
            </div>
          ))}
          {market.length === 0 && !error && <p className="text-sm text-muted">Loading prices…</p>}
        </div>
      </section>

      <section id="rooms">
        <h2 className="mb-3 text-lg font-semibold">Rooms</h2>
        {roomError && <p className="text-sm text-bad">Could not load rooms: {roomError}</p>}
        {rooms && rooms.length === 0 && (
          <div className="card text-sm text-muted">
            No rooms yet. <Link className="text-accent underline" href="/create">Create the first one</Link>.
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rooms?.map((r) => (
            <Link key={r.address} href={`/room/${r.address}`} className="card block transition hover:border-accent/60">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{r.name || short(r.address)}</span>
                <span className={`chip ${r.status === 1 ? "border-accent/50 text-accent" : ""}`}>{STATUS_LABEL[r.status]}</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <div className="text-muted">Players</div>
                  <div className="font-mono">
                    {r.joined}/{r.size}
                  </div>
                </div>
                <div>
                  <div className="text-muted">Per round</div>
                  <div className="font-mono">
                    {money(r.contribution)} +{money(r.interest)}
                  </div>
                </div>
                <div>
                  <div className="text-muted">Round</div>
                  <div className="font-mono">{r.roundSecs >= 60 ? `${Math.round(r.roundSecs / 60)} min` : `${r.roundSecs}s`}</div>
                </div>
              </div>
              <div className="mt-3 text-xs text-muted">
                Deposit {money(r.deposit)}
                {r.status === 1 && ` · round ${r.round}/${r.size}`}
                {r.status === 1 && r.topBid > 0 && ` · top bid ${money(r.topBid)}`}
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
