/** Spaces calls to one provider and backs off when it answers 429. */
export class Limiter {
  private next = 0;
  constructor(private gapMs: number) {}

  private async slot() {
    const at = Math.max(Date.now(), this.next);
    this.next = at + this.gapMs;
    if (at > Date.now()) await new Promise((r) => setTimeout(r, at - Date.now()));
  }

  /** How long a new call would wait. Lets a caller serve cached data instead of queueing. */
  get backlogMs() {
    return Math.max(0, this.next - Date.now());
  }

  async json<T>(url: string, init: { headers?: Record<string, string>; tries?: number } = {}): Promise<T> {
    const tries = init.tries ?? 3;
    for (let i = 1; ; i++) {
      await this.slot();
      const res = await fetch(url, { headers: { accept: "application/json", ...init.headers }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
      if (res.ok) return (await res.json()) as T;
      await res.body?.cancel();
      if (i >= tries || (res.status !== 429 && res.status < 500)) throw new Error(`${new URL(url).host} answered ${res.status}`);
      this.next = Math.max(this.next, Date.now() + 15_000 * i);
    }
  }
}
