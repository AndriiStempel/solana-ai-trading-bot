import type { Block, Depth, Kind, Pair, Quote } from "../terminal/types";
import { Limiter } from "./limiter";

const HOST = "https://api.jup.ag";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDC_UNITS = 1e6;
/** Without a key Jupiter allows about 30 calls a minute, with a free key 60. */
const key = process.env.JUPITER_API_KEY;
const limiter = new Limiter(key ? 1_050 : 2_100, 4);
/** Quotes count against a separate allowance, so slow depth checks never delay prices. */
const quotes = new Limiter(key ? 1_050 : 3_000, 6);
const headers: Record<string, string> = key ? { "x-api-key": key } : {};

type Stats = { priceChange?: number; buyVolume?: number; sellVolume?: number; numBuys?: number; numSells?: number } | null | undefined;
export type JupToken = {
  id: string; name: string; symbol: string; decimals: number; tags?: string[] | null; usdPrice?: number | null; liquidity?: number | null;
  holderCount?: number | null; organicScore?: number; stats5m?: Stats; stats1h?: Stats; stats24h?: Stats;
  audit?: { isSus?: boolean; mintAuthorityDisabled?: boolean; freezeAuthorityDisabled?: boolean; topHoldersPercentage?: number; devMints?: number; devBalancePercentage?: number } | null;
  launchpad?: string | null; firstPool?: { createdAt?: string } | null;
};

const volume = (s: Stats) => (s?.buyVolume ?? 0) + (s?.sellVolume ?? 0);
/** Dollar-pegged, staked SOL and lending receipts move with something else and give nothing to trade. */
const SKIP = ["stable", "lst", "original-lst", "yb", "jup-lend-earn", "duplicate"];
export const PAIR_COUNT = 200;

const kind = (tags: string[]): Kind => (tags.includes("major") ? "major" : tags.includes("stocks") || tags.includes("rwa") ? "stock" : tags.includes("meme") ? "meme" : tags.includes("defi") ? "defi" : "other");

function block(t: JupToken): Block | null {
  const a = t.audit ?? {};
  if (a.isSus) return "flagged";
  if (!a.mintAuthorityDisabled || !a.freezeAuthorityDisabled) return "issuer";
  if ((a.topHoldersPercentage ?? 100) > 60) return "holders";
  if ((t.liquidity ?? 0) < 100_000) return "thin";
  if (volume(t.stats24h) < 50_000) return "inactive";
  return null;
}

/** Text from token metadata is written by strangers: keep it short, printable and single-line. */
export const clean = (s: string, max: number) => s.replace(/[^\p{L}\p{N}\p{P}\p{S} ]/gu, "").trim().slice(0, max);

export function selectPairs(tokens: JupToken[]): Pair[] {
  const seen = new Set<string>();
  return tokens
    .filter((t) => t.usdPrice && t.stats24h && (t.liquidity ?? 0) >= 20_000 && !(t.tags ?? []).some((x) => SKIP.includes(x)) && !/^(jl)?USD|USD[A-Z]?$/i.test(t.symbol))
    .sort((a, b) => volume(b.stats24h) - volume(a.stats24h))
    .filter((t) => {
      const sym = t.symbol.toUpperCase();
      return !seen.has(sym) && !!seen.add(sym);
    })
    .slice(0, PAIR_COUNT)
    .map((t) => ({
      mint: t.id,
      sym: clean(t.symbol, 12) || t.id.slice(0, 4),
      name: clean(t.name, 32),
      decimals: t.decimals,
      kind: kind(t.tags ?? []),
      price: t.usdPrice!,
      ch1h: (t.stats1h?.priceChange ?? 0) / 100,
      ch24h: (t.stats24h?.priceChange ?? 0) / 100,
      vol24h: Math.round(volume(t.stats24h)),
      buy1h: volume(t.stats1h) ? (t.stats1h!.buyVolume ?? 0) / volume(t.stats1h) : 0.5,
      liq: Math.round(t.liquidity ?? 0),
      holders: t.holderCount ?? 0,
      organic: Math.round(t.organicScore ?? 0),
      topHolders: (t.audit?.topHoldersPercentage ?? 0) / 100,
      block: block(t),
    }));
}

/** The most traded verified tokens on Solana. One call covers the whole list. */
export const fetchPairs = async (): Promise<Pair[]> => selectPairs(await limiter.json<JupToken[]>(`${HOST}/tokens/v2/tag?query=verified`, { headers }));

/** The 30 newest tokens on Solana. */
export const fetchRecent = () => limiter.json<JupToken[]>(`${HOST}/tokens/v2/recent`, { headers, tries: 1 });
/** Tokens people trade right now, the most traded and the most active in turn. */
export const fetchYoung = (round: number) => limiter.json<JupToken[]>(`${HOST}/tokens/v2/${round % 2 ? "toptrending/5m" : "toptraded/1h"}?limit=100`, { headers, tries: 1 });
/** Up to 100 tokens by address. */
export const fetchTokens = (mints: string[]) => limiter.json<JupToken[]>(`${HOST}/tokens/v2/search?query=${mints.slice(0, 100).join(",")}`, { headers, tries: 1 });

/** Current prices, 50 mints per call. A mint without a reliable price is left out. */
export async function fetchPrices(mints: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (let i = 0; i < mints.length; i += 50) {
    const part = await limiter.json<Record<string, { usdPrice?: number }>>(`${HOST}/price/v3?ids=${mints.slice(i, i + 50).join(",")}`, { headers });
    for (const [mint, p] of Object.entries(part)) if (p?.usdPrice) out[mint] = p.usdPrice;
  }
  return out;
}

const SIZES = [100, 1_000, 10_000];

/**
 * Most Solana pairs trade through pools and have no order book. Quotes for growing sizes show what
 * a trade would really cost, across every pool that Jupiter routes through.
 */
export async function fetchDepth(pair: Pick<Pair, "mint" | "decimals" | "price">, sizes = SIZES): Promise<Depth> {
  const unit = 10 ** pair.decimals;
  const order = (from: string, to: string, amount: number) =>
    quotes.json<{ outAmount: string }>(`${HOST}/swap/v2/order?inputMint=${from}&outputMint=${to}&amount=${Math.round(amount)}`, { headers });
  const asks: Quote[] = [];
  const bids: Quote[] = [];
  for (const usd of sizes) {
    try {
      const got = Number((await order(USDC, pair.mint, usd * USDC_UNITS)).outAmount) / unit;
      if (got > 0) asks.push({ usd, price: usd / got });
      const tokens = Math.round((usd / pair.price) * unit) / unit;
      const back = Number((await order(pair.mint, USDC, tokens * unit)).outAmount) / USDC_UNITS;
      if (back > 0) bids.push({ usd, price: back / tokens });
    } catch {
      break; /* No route at this size, so larger ones will not have one either. */
    }
  }
  return { t: Date.now(), mid: asks[0] && bids[0] ? (asks[0].price + bids[0].price) / 2 : pair.price, asks, bids };
}
