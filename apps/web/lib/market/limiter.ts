/** Spaces calls to one provider and backs off when it answers 429. */
export class Limiter {
  private next = 0;
  /** `burst` calls may go out at once after a quiet spell. */
  constructor(private gapMs: number, private burst = 1) {}

  private async slot() {
    const free = Math.max(this.next, Date.now() - (this.burst - 1) * this.gapMs);
    this.next = free + this.gapMs;
    if (free > Date.now()) await new Promise((r) => setTimeout(r, free - Date.now()));
  }

  /** How long a new call would wait. Lets a caller serve cached data instead of queueing. */
  get backlogMs() {
    return Math.max(0, this.next - Date.now());
  }

  async json<T>(url: string, init: { headers?: Record<string, string>; tries?: number } = {}): Promise<T> {
    const tries = init.tries ?? 3;
    for (let i = 1; ; i++) {
      await this.slot();
      const res = await fetch(url, { headers: { accept: "application/json", ...init.headers }, signal: AbortSignal.timeout(20_000), cache: "no-store" }).catch(() => null);
      if (res?.ok) return (await res.json()) as T;
      await res?.body?.cancel();
      /* No answer at all is treated like a busy one: a browser hides the status of a refused call. */
      const refused = !!res && res.status !== 429 && res.status < 500;
      if (!refused) this.next = Math.max(this.next, Date.now() + 15_000 * i);
      if (i >= tries || refused) throw new Error(`${new URL(url).host} answered ${res?.status ?? "nothing"}`);
    }
  }
}
