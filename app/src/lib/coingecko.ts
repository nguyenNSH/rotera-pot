// Server-only CoinGecko client (onchain endpoints). The API key never leaves the server.
import "server-only";
import { GAME_TOKENS, MIN_DEPTH_2PCT_USD, MIN_LIQUIDITY_USD, type GameToken } from "./tokens";

const KEY = process.env.COINGECKO_API_KEY?.trim();
// With a key: Pro API (Analyst plan). Without: the public keyless API, slower and rate-limited.
const BASE = KEY ? "https://pro-api.coingecko.com/api/v3/onchain" : "https://api.geckoterminal.com/api/v2";

type CacheEntry = { at: number; data: unknown };
const cache = new Map<string, CacheEntry>();

async function cg<T>(path: string, ttlMs: number): Promise<T> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;
  const res = await fetch(BASE + path, {
    headers: { accept: "application/json", ...(KEY ? { "x-cg-pro-api-key": KEY } : {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    if (hit) return hit.data as T; // serve stale data rather than nothing
    throw new Error(`CoinGecko ${res.status} for ${path}`);
  }
  const data = (await res.json()) as T;
  cache.set(path, { at: Date.now(), data });
  return data;
}

export type TokenMarket = {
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

type PoolResponse = {
  data: {
    attributes: {
      base_token_price_usd: string;
      quote_token_price_usd: string;
      reserve_in_usd: string;
      price_change_percentage?: { h24?: string };
      volume_usd?: { h24?: string };
    };
    relationships: { base_token: { data: { id: string } } };
  }[];
};

/** Live price, 24h change and pool liquidity for every game token (one batched call, cached 20s). */
export async function getMarket(): Promise<TokenMarket[]> {
  const pools = GAME_TOKENS.map((t) => t.pool).join(",");
  const r = await cg<PoolResponse>(`/networks/solana/pools/multi/${pools}`, 20_000);
  return GAME_TOKENS.map((t) => {
    const p = r.data.find((d) => {
      const a = d as unknown as { attributes: { address?: string } };
      return a.attributes.address === t.pool;
    });
    if (!p) {
      return { symbol: t.symbol, name: t.name, priceUsd: 0, change24h: null, liquidityUsd: 0, depth2pctUsd: 0, volume24h: 0, eligible: false, color: t.color };
    }
    const isBase = p.relationships.base_token.data.id.endsWith(t.mainnetMint);
    const price = Number(isBase ? p.attributes.base_token_price_usd : p.attributes.quote_token_price_usd);
    const liq = Number(p.attributes.reserve_in_usd);
    // For a constant-product pool, moving the price 2% takes roughly 0.5% of total liquidity.
    const depth = liq * 0.005;
    const ch = p.attributes.price_change_percentage?.h24;
    return {
      symbol: t.symbol,
      name: t.name,
      priceUsd: price,
      change24h: ch !== undefined && isBase ? Number(ch) : null,
      liquidityUsd: liq,
      depth2pctUsd: depth,
      volume24h: Number(p.attributes.volume_usd?.h24 ?? 0),
      eligible: liq >= MIN_LIQUIDITY_USD && depth >= MIN_DEPTH_2PCT_USD,
      color: t.color,
    };
  });
}

export async function getPrice(token: GameToken): Promise<number> {
  const m = await getMarket();
  const p = m.find((x) => x.symbol === token.symbol)?.priceUsd ?? 0;
  if (!(p > 0)) throw new Error(`No CoinGecko price for ${token.symbol}`);
  return p;
}

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };

/** OHLCV candles of the token's real pool, priced in USD (cached 60s). */
export async function getCandles(token: GameToken, timeframe: "minute" | "hour" | "day", aggregate: number, limit: number) {
  const q = `?aggregate=${aggregate}&limit=${limit}&currency=usd&token=${token.mainnetMint}`;
  const r = await cg<{ data: { attributes: { ohlcv_list: number[][] } } }>(
    `/networks/solana/pools/${token.pool}/ohlcv/${timeframe}${q}`,
    60_000,
  );
  const rows = r.data.attributes.ohlcv_list
    .map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }))
    .sort((a, b) => a.time - b.time);
  return rows as Candle[];
}

export const usingProKey = () => Boolean(KEY);
