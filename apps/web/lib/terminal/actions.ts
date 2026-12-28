import * as engine from "./engine";

export type Action =
  | { type: "deposit" | "withdraw"; sym: "USDC" | "SOL"; amount: number }
  | { type: "withdrawAll"; sellFirst: boolean }
  | { type: "run"; on: boolean }
  | { type: "closeAll" }
  | { type: "close"; id: string }
  | { type: "limits"; limits: engine.Limits }
  | { type: "reset" };

/** Every change a person can make to the paper account. Unknown or malformed input throws. */
export function apply(s: engine.State, a: Action, m: engine.Market): engine.State {
  switch (a.type) {
    case "deposit":
    case "withdraw":
      if (a.sym !== "USDC" && a.sym !== "SOL") throw new engine.MoneyError("amount");
      return engine[a.type](s, a.sym, a.amount, m);
    case "withdrawAll":
      return engine.withdrawAll(s, !!a.sellFirst, m);
    case "run":
      return s.vault ? { ...s, running: !!a.on, pausedUntil: a.on ? 0 : s.pausedUntil } : s;
    case "closeAll":
      return engine.closeAll({ ...s, running: false }, m, "manual");
    case "close":
      if (s.positions.some((p) => p.id === a.id && !m.quote(p.mint))) throw new engine.MoneyError("price");
      return engine.mark(engine.closePosition(s, String(a.id), m, "manual"), m);
    case "limits": {
      const limits = Object.fromEntries([...Object.keys(engine.LIMIT_RANGE), "sideways", "style"].map((k) => [k, a.limits[k as keyof engine.Limits]])) as engine.Limits;
      if (!engine.validLimits(limits)) throw new engine.MoneyError("amount");
      return { ...s, limits };
    }
    case "reset":
      return { ...engine.emptyState(), limits: s.limits };
    default:
      throw new Error("unknown action");
  }
}
