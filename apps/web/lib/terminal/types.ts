export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

/** Why the bot leaves a pair alone. The pair is still shown. */
export type Block = "issuer" | "holders" | "thin" | "inactive" | "flagged";
export type Kind = "major" | "meme" | "defi" | "stock" | "other";

export type Pair = {
  mint: string;
  sym: string;
  name: string;
  decimals: number;
  kind: Kind;
  price: number;
  /** Shares, not percent: 0.05 is +5%. */
  ch1h: number;
  ch24h: number;
  vol24h: number;
  /** Buy share of the last hour's volume, 0 to 1. */
  buy1h: number;
  liq: number;
  holders: number;
  organic: number;
  topHolders: number;
  block: Block | null;
};

/** One Jupiter quote: average fill price for a trade of this size. */
export type Quote = { usd: number; price: number };
export type Depth = { t: number; mid: number; asks: Quote[]; bids: Quote[] };
export type Trade = { t: number; side: "buy" | "sell"; usd: number; price: number; id: string };
