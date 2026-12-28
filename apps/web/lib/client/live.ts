import type { Action } from "../terminal/actions";
import type { Candle, Depth, Trade } from "../terminal/types";
import type { Backend, Tf, View } from "./backend";

type Entry = { at: number; busy: boolean; value: unknown };

export class LiveBackend implements Backend {
  readonly tfs: Tf[] = ["1m", "5m", "15m", "1h", "4h", "1d"];
  private current: View | null = null;
  private listeners = new Set<() => void>();
  private cache = new Map<string, Entry>();
  private timer: ReturnType<typeof setInterval>;

  constructor() {
    void this.poll();
    this.timer = setInterval(() => document.visibilityState === "visible" && void this.poll(), 2_500);
  }
  private emit() {
    this.listeners.forEach((f) => f());
  }
  private async poll() {
    try {
      const res = await fetch("/api/view");
      if (!res.ok) throw new Error();
      this.current = (await res.json()) as View;
    } catch {
      if (this.current) this.current = { ...this.current, now: Date.now(), problem: "offline" };
    }
    this.emit();
  }
  private pull<V>(url: string, ttl: number): V | null {
    const e = this.cache.get(url) ?? { at: 0, busy: false, value: null };
    this.cache.set(url, e);
    if (!e.busy && Date.now() - e.at > ttl) {
      e.busy = true;
      fetch(url)
        .then(async (res) => {
          if (res.ok) e.value = await res.json();
        })
        .catch(() => {})
        .finally(() => {
          e.busy = false;
          e.at = Date.now();
          this.emit();
        });
    }
    return e.value as V | null;
  }

  view = () => this.current;
  subscribe(f: () => void) {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  }
  async act(a: Action) {
    const res = await fetch("/api/action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) });
    if (!res.ok) throw new Error("rejected");
    this.current = (await res.json()) as View;
    this.emit();
  }
  candles(mint: string, tf: Tf) {
    const cs = this.pull<Candle[]>(`/api/candles?mint=${mint}&tf=${tf}`, tf === "1m" ? 30_000 : 60_000);
    const row = this.current?.rows.find((r) => r.mint === mint);
    if (!cs?.length || !row?.at) return cs;
    const last = cs[cs.length - 1];
    return [...cs.slice(0, -1), { ...last, c: row.price, h: Math.max(last.h, row.price), l: Math.min(last.l, row.price) }];
  }
  depth = (mint: string) => this.pull<Depth>(`/api/depth?mint=${mint}`, 30_000);
  trades = (mint: string) => this.pull<Trade[]>(`/api/trades?mint=${mint}`, 30_000);
  stop() {
    clearInterval(this.timer);
  }
}
