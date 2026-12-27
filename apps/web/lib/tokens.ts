export type Sym = "USDC" | "SOL" | "JUP" | "JTO" | "PYTH";
export type Tradable = Exclude<Sym, "USDC">;
/** Token balances in base units (lamports for SOL, 10^-6 for USDC), always integers. */
export type Holdings = Record<Sym, number>;

export const TOKENS: Record<Sym, { name: string; decimals: number; color: string }> = {
  USDC: { name: "USD Coin", decimals: 6, color: "#3b82d6" },
  SOL: { name: "Solana", decimals: 9, color: "#8f73ff" },
  JUP: { name: "Jupiter", decimals: 6, color: "#8fbf3f" },
  JTO: { name: "Jito", decimals: 9, color: "#3fae9a" },
  PYTH: { name: "Pyth Network", decimals: 6, color: "#c76fd6" },
};

export const ALL: Sym[] = ["USDC", "SOL", "JUP", "JTO", "PYTH"];
export const MARKET: Tradable[] = ["SOL", "JUP", "JTO", "PYTH"];
/** Tokens the user funds the vault with. Holding them counts as free funds. */
export const FREE: Sym[] = ["USDC", "SOL"];
/** Tokens the bot may hold as open positions. */
export const POSITION: Tradable[] = ["JUP", "JTO", "PYTH"];

export const toUnits = (sym: Sym, amount: number) => Math.round(amount * 10 ** TOKENS[sym].decimals);
export const fromUnits = (sym: Sym, units: number) => units / 10 ** TOKENS[sym].decimals;
export const emptyHoldings = (): Holdings => ({ USDC: 0, SOL: 0, JUP: 0, JTO: 0, PYTH: 0 });

/** Parses what a person typed ("1 234,5" or "1234.5"). Returns null when it is not a positive amount. */
export function parseAmount(sym: Sym, text: string): number | null {
  const clean = text.replace(/[\s\u00a0]/g, "").replace(",", ".");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(clean)) return null;
  const units = Math.floor(Number(clean) * 10 ** TOKENS[sym].decimals + 1e-6);
  return Number.isSafeInteger(units) && units > 0 ? units : null;
}
