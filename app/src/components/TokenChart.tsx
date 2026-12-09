"use client";
// Candlestick chart of a game token's real pool, from CoinGecko onchain OHLCV.
import { useEffect, useRef, useState } from "react";
import { CandlestickSeries, ColorType, createChart, type UTCTimestamp } from "lightweight-charts";

const RANGES = ["1h", "6h", "24h", "7d"] as const;

export default function TokenChart({ symbol, height = 260 }: { symbol: string; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState<(typeof RANGES)[number]>("6h");
  const [state, setState] = useState<{ change: number | null; last: number | null; error: string | null }>({
    change: null,
    last: null,
    error: null,
  });

  useEffect(() => {
    if (!box.current) return;
    const chart = createChart(box.current, {
      height,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#9b9bb4" },
      grid: { vertLines: { color: "#22223a" }, horzLines: { color: "#22223a" } },
      rightPriceScale: { borderColor: "#2a2a3d" },
      timeScale: { borderColor: "#2a2a3d", timeVisible: true, secondsVisible: false },
      autoSize: true,
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#34d399",
      downColor: "#f87171",
      borderVisible: false,
      wickUpColor: "#34d399",
      wickDownColor: "#f87171",
      priceFormat: { type: "price", precision: 6, minMove: 0.000001 },
    });
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch(`/api/chart?symbol=${symbol}&range=${range}`).then((x) => x.json());
        if (!alive) return;
        if (r.error) return setState((s) => ({ ...s, error: r.error }));
        const c = r.candles as { time: number; open: number; high: number; low: number; close: number }[];
        series.setData(c.map((k) => ({ ...k, time: k.time as UTCTimestamp })));
        chart.timeScale().fitContent();
        if (c.length > 1) {
          const first = c[0].open;
          const last = c[c.length - 1].close;
          setState({ change: ((last - first) / first) * 100, last, error: null });
        }
      } catch (e) {
        if (alive) setState((s) => ({ ...s, error: (e as Error).message }));
      }
    };
    load();
    const t = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
      chart.remove();
    };
  }, [symbol, range, height]);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-sm">
          <span className="font-semibold">{symbol}</span>
          {state.change !== null && (
            <span className={`ml-2 ${state.change >= 0 ? "text-good" : "text-bad"}`}>
              {state.change >= 0 ? "+" : ""}
              {state.change.toFixed(2)}% · {range}
            </span>
          )}
        </div>
        <div className="flex gap-1">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`rounded-md px-2 py-0.5 text-xs ${r === range ? "bg-accent text-black" : "text-muted hover:text-text"}`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>
      <div ref={box} style={{ height }} />
      {state.error && <p className="mt-1 text-xs text-bad">Chart unavailable: {state.error}</p>}
      <p className="mt-1 text-[11px] text-muted">Real {symbol} pool on Solana · data by CoinGecko API</p>
    </div>
  );
}
