import { clean } from "../terminal/indicators";
import type { Candle, Trade } from "../terminal/types";
import { Limiter } from "./limiter";

const HOST = "https://api.geckoterminal.com/api/v2/networks/solana";
/** GeckoTerminal documents about 5 keyless calls a minute, shared by IP address. */
const limiter = new Limiter(12_500, 4);
export const geckoBacklog = () => limiter.backlogMs;

export type Interval = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";
const PATH: Record<Interval, [string, number]> = { "1m": ["minute", 1], "5m": ["minute", 5], "15m": ["minute", 15], "1h": ["hour", 1], "4h": ["hour", 4], "1d": ["day", 1] };

/** The deepest pool for each mint, up to 30 mints per call. */
export async function fetchTopPools(mints: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (let i = 0; i < mints.length; i += 30) {
    const r = await limiter.json<{ data: { attributes: { address: string }; relationships?: { top_pools?: { data?: { id: string }[] } } }[] }>(`${HOST}/tokens/multi/${mints.slice(i, i + 30).join(",")}`);
    for (const t of r.data) {
      const id = t.relationships?.top_pools?.data?.[0]?.id;
      if (id) out[t.attributes.address] = id.replace(/^solana_/, "");
    }
  }
  return out;
}

/** The busiest pool of one token. A deep pool can sit idle, and its candles would then be empty. */
export async function fetchBusiestPool(mint: string): Promise<string | null> {
  const r = await limiter.json<{ data: { attributes: { address: string; reserve_in_usd: string; volume_usd: { h24?: string } } }[] }>(`${HOST}/tokens/${mint}/pools?sort=h24_volume_usd_desc&page=1`);
  const pools = r.data.map(({ attributes: a }) => ({ id: a.address, liq: Number(a.reserve_in_usd), vol: Number(a.volume_usd.h24 ?? 0) })).filter((p) => p.liq > 5_000);
  return pools.sort((a, b) => b.vol - a.vol)[0]?.id ?? null;
}

export async function fetchCandles(pool: string, mint: string, interval: Interval, limit = 500, before?: number, tries?: number): Promise<Candle[]> {
  const [unit, aggregate] = PATH[interval];
  const r = await limiter.json<{ data: { attributes: { ohlcv_list: [number, number, number, number, number, number][] } } }>(
    `${HOST}/pools/${pool}/ohlcv/${unit}?aggregate=${aggregate}&limit=${limit}&currency=usd&token=${mint}${before ? `&before_timestamp=${Math.floor(before / 1000)}` : ""}`,
    { tries },
  );
  return clean(r.data.attributes.ohlcv_list.map(([t, o, h, l, c, v]) => ({ t: t * 1000, o, h, l, c, v })).sort((a, b) => a.t - b.t));
}

export async function fetchTrades(pool: string, mint: string): Promise<Trade[]> {
  const r = await limiter.json<{
    data: { id: string; attributes: { block_timestamp: string; kind: "buy" | "sell"; volume_in_usd: string; from_token_address: string; price_from_in_usd: string; price_to_in_usd: string } }[];
  }>(`${HOST}/pools/${pool}/trades?token=${mint}`);
  return r.data.map(({ id, attributes: a }) => {
    const sold = a.from_token_address === mint;
    return { id, t: Date.parse(a.block_timestamp), side: sold ? "sell" : "buy", usd: Number(a.volume_in_usd), price: Number(sold ? a.price_from_in_usd : a.price_to_in_usd) };
  });
}
