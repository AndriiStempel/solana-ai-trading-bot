import { Limiter } from "./limiter";

/** RugCheck allows 15 calls a minute. */
const limiter = new Limiter(5_000, 3);

export type RugReport = {
  mintAuthority?: unknown;
  token?: { supply?: number } | null;
  topHolders?: { address: string; owner: string; pct: number }[] | null;
  knownAccounts?: Record<string, { type?: string }> | null;
  markets?: { lp?: { lpLockedPct?: number; quoteUSD?: number; baseUSD?: number } | null }[] | null;
  transferFee?: { pct?: number } | null;
  graphInsidersDetected?: number;
  insiderNetworks?: { currentHolding?: number }[] | null;
  rugged?: boolean;
};
/** What the six checks need, as shares from 0 to 1. null means the source did not say. */
export type Safety = { locked: number | null; mintOff: boolean | null; top10: number | null; tax: number | null; linked: number | null };

const known = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function readReport(r: RugReport): Safety {
  /* The deepest pool decides: most coins also have tiny pools that anyone may open. */
  const size = (m: NonNullable<RugReport["markets"]>[number]) => (m.lp?.quoteUSD ?? 0) + (m.lp?.baseUSD ?? 0);
  const main = [...(r.markets ?? [])].sort((a, b) => size(b) - size(a))[0]?.lp?.lpLockedPct;
  const pool = (a: string) => ["AMM", "LOCKER"].includes(r.knownAccounts?.[a]?.type ?? "");
  const people = r.topHolders?.filter((h) => !pool(h.owner) && !pool(h.address));
  const supply = r.token?.supply;
  const linked = r.graphInsidersDetected === 0 ? 0 : r.insiderNetworks?.every((n) => known(n.currentHolding)) && supply ? r.insiderNetworks.reduce((a, n) => a + n.currentHolding!, 0) / supply : null;
  return {
    locked: r.rugged ? 0 : known(main) ? main / 100 : null,
    mintOff: r.mintAuthority === undefined ? null : r.mintAuthority === null,
    top10: people?.length && people.every((h) => known(h.pct)) ? people.slice(0, 10).reduce((a, h) => a + h.pct, 0) / 100 : null,
    tax: known(r.transferFee?.pct) ? r.transferFee.pct / 100 : null,
    linked,
  };
}

export const fetchSafety = async (mint: string) => readReport(await limiter.json<RugReport>(`https://api.rugcheck.xyz/v1/tokens/${mint}/report`, { tries: 1 }));
