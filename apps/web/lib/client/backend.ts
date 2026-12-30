import type { Action } from "../terminal/actions";
import type { Author, State } from "../terminal/engine";
import type { ScanLine } from "../terminal/scan";
import type { Candle, Depth, Trade } from "../terminal/types";
import type { Phase, Row } from "../terminal/world";

export type Tf = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";
export const TF_MS: Record<Tf, number> = { "1m": 60_000, "5m": 300_000, "15m": 900_000, "1h": 3_600_000, "4h": 14_400_000, "1d": 86_400_000 };

export type View = {
  mode: "live" | "replay";
  now: number;
  rows: Row[];
  state: State;
  phase: Phase;
  analyst: Author;
  problem: string | null;
  /** The last checks of the scanner, newest first. Only where the scanner works. */
  scan?: ScanLine[];
  /** Pairs whose candle history has not arrived yet. */
  pending: number;
};

/** The interface talks to one of two markets through this: the live server or the recording. */
export interface Backend {
  readonly tfs: Tf[];
  view(): View | null;
  subscribe(changed: () => void): () => void;
  act(a: Action): Promise<void>;
  /** null while loading. Reading a value also asks for a refresh when it is old. */
  candles(mint: string, tf: Tf): Candle[] | null;
  depth(mint: string): Depth | null;
  trades(mint: string): Trade[] | null;
  stop(): void;
}
