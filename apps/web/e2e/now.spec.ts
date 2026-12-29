import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import * as engine from "@/lib/terminal/engine";
import { BAR } from "@/lib/terminal/signals";
import type { Snapshot } from "@/lib/terminal/snapshot";
import type { Candle } from "@/lib/terminal/types";
import { Recording, SOL_MINT } from "@/lib/terminal/world";

/* Needs a build made with HOSTED=1. The sources are played by the recording, at a moment when the rules buy. */
const rec = new Recording(JSON.parse(readFileSync("public/snapshot.json", "utf8")) as Snapshot);
const MIN = 60_000;
let T = 0;
let mint = "";
const m0 = rec.market(rec.start);
rec.advance({ ...engine.deposit(engine.emptyState(), "USDC", 8_000, m0), running: true }, rec.start, rec.start + 3 * 96 * BAR, (s, now) => {
  if (!T && s.positions.length === 1) [T, mint] = [now, s.positions[0].mint];
});
const track = rec.tracks.get(mint)!;

type World = { now: number; bars: (m: string) => Candle[]; price: (m: string) => number | null; down?: boolean };
async function play(context: BrowserContext, w: World) {
  await context.unrouteAll();
  await context.route("**/api/pairs", (r) => r.fulfill({ json: rec.snap.pairs }));
  await context.route("**/api/history?*", (r) => {
    const bars = w.bars(new URL(r.request().url()).searchParams.get("mint")!);
    return bars.length ? r.fulfill({ json: bars }) : r.fulfill({ status: 503, json: {} });
  });
  await context.route("https://api.geckoterminal.com/**", (r) => r.abort());
  await context.route("https://api.jup.ag/**", (r) => {
    const url = new URL(r.request().url());
    if (w.down || !url.pathname.startsWith("/price")) return r.abort();
    return r.fulfill({ json: Object.fromEntries(url.searchParams.get("ids")!.split(",").flatMap((m) => { const p = w.price(m); return p ? [[m, { usdPrice: p }]] : []; })) });
  });
}
const history = (now: number) => (m: string) => rec.tracks.get(m)?.bars.filter((b) => b.t + BAR <= now) ?? [];
async function begin(page: Page, sum?: string, style?: string) {
  const box = page.getByRole("dialog", { name: "З якої суми почнемо?" });
  await expect(box).toBeVisible();
  if (sum) await box.getByLabel("Стартова сума").fill(sum);
  if (style) await box.getByRole("button", { name: style }).click();
  await box.getByRole("button", { name: /Запустити бота з/ }).click();
  await expect(box).toBeHidden();
}
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("tradbot-now-v1")!).state) as Promise<engine.State>;

test("наживо: рахунок починається зараз, бот сам купує, а закрита вкладка не ховає стоп", async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem("tradbot-prefs-v3", '{"source":"live","language":"uk"}'));
  await page.clock.install({ time: T + MIN });
  await play(context, { now: T, bars: history(T), price: (m) => rec.quotePrice(m, T) });
  await page.goto("/overview");
  const box = page.getByRole("dialog", { name: "З якої суми почнемо?" });
  await expect(box).toBeVisible();
  for (const bad of ["99", "10001", "abc", ""]) {
    await box.getByLabel("Стартова сума").fill(bad);
    await expect(box.getByRole("button", { name: "Запустити бота", exact: true })).toBeDisabled();
  }
  await box.getByRole("button", { name: /5.000/ }).click();
  await expect(box.getByText("Планета")).toBeVisible();
  await box.getByLabel("Вибрати суму").press("End");
  await expect(box.getByText("Зоря")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("tradbot-now-v1") && JSON.parse(localStorage.getItem("tradbot-now-v1")!).state.vault)).toBeNull();
  await begin(page, "8000", "Обережний тренд");
  await expect(page.getByText("Наживо", { exact: true })).toBeVisible();
  await expect(page.getByText("Запис реального ринку")).toHaveCount(0);
  /* Quotes never answer here, so up to two decisions wait their full 10 s. */
  await expect(page.getByText(/^[1-9]\d* з 18$/)).toBeAttached({ timeout: 30_000 });
  const s = await saved(page);
  expect(s.closed).toHaveLength(0);
  expect(s.net).toBe(8_000);
  for (const t of [...s.moves.map((x) => x.t), ...s.positions.map((p) => p.openedAt), ...s.equity.map((p) => p.t)]) expect(t).toBeGreaterThanOrEqual(T + MIN);
  const bought = s.positions.find((p) => p.mint === mint)!;
  expect(bought).toBeTruthy();

  /* The page closes. The price falls through the stop and comes back before the visitor returns. */
  await page.goto("about:blank");
  const back = T + 6 * BAR;
  const flat = (m: string): Candle[] => {
    const old = history(T)(m);
    if (!old.length) return [];
    const c = m === mint ? bought.entry : old.at(-1)!.c;
    return [...old, ...Array.from({ length: 6 }, (_, i) => ({ t: T + i * BAR, o: c, h: c, l: m === mint && i === 2 ? bought.stop * 0.99 : c, c, v: 1 }))];
  };
  await page.clock.setSystemTime(back + MIN);
  await play(context, { now: back, bars: flat, price: (m) => (m === mint ? bought.entry : rec.quotePrice(m, T)) });
  await page.goto("/overview");
  await expect(page.getByTestId("profit")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(async () => (await saved(page)).closed.find((c) => c.mint === mint)?.reason, { timeout: 20_000 }).toBe("stop");
  const closed = (await saved(page)).closed.find((c) => c.mint === mint)!;
  expect(closed.closedAt).toBeGreaterThan(T + 2 * BAR);
  expect(closed.closedAt).toBeLessThanOrEqual(T + 3 * BAR);
});

test("наживо: без цін бот не торгує і каже про це", async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem("tradbot-prefs-v3", '{"source":"live","language":"uk"}'));
  await page.clock.install({ time: T + MIN });
  const world: World = { now: T, bars: history(T), price: (m) => (m === SOL_MINT ? rec.quotePrice(m, T) : null) };
  await play(context, world);
  await page.goto("/overview");
  await begin(page);
  await expect(page.getByTestId("total").or(page.getByTestId("profit"))).toHaveText("$0,00");
  world.down = true;
  await page.clock.fastForward(3 * MIN);
  await expect(page.getByText(/За застарілими цінами бот не торгує/)).toBeAttached();
  await page.getByRole("button", { name: "Стоп", exact: true }).click();
  await page.getByRole("button", { name: /Не відкривати нові угоди/ }).click();
  await expect(page.getByText(/Дію не виконано/)).toBeVisible();
});

test("наживо: друга вкладка забирає бота собі", async ({ page, context }) => {
  await context.addInitScript(() => localStorage.setItem("tradbot-prefs-v3", '{"source":"live","language":"uk"}'));
  await play(context, { now: T, bars: () => [], price: (m) => rec.quotePrice(m, T) });
  await page.goto("/overview");
  await begin(page, "250");
  const second = await context.newPage();
  await second.goto("/overview");
  await expect(second.getByText(/у сейфі \$250/)).toBeVisible();
  await expect(page.getByText(/Бот працює в іншій вкладці/)).toBeAttached();
  await expect(second.getByText(/Бот працює в іншій вкладці/)).toHaveCount(0);
});

test("наживо: вікно не чекає на ціни, а бот стартує, щойно вони прийдуть", async ({ page, context }) => {
  await context.addInitScript(() => localStorage.setItem("tradbot-prefs-v3", '{"source":"live","language":"uk"}'));
  await play(context, { now: T, bars: () => [], price: (m) => rec.quotePrice(m, T) });
  let open = () => {};
  const gate = new Promise<void>((r) => (open = r));
  await context.route("https://api.jup.ag/price/**", async (r) => (await gate, r.fallback()));
  await page.goto("/overview");
  const box = page.getByRole("dialog", { name: "З якої суми почнемо?" });
  await box.getByRole("button", { name: /Запустити бота з/ }).click();
  await expect(box.getByRole("button", { name: "Отримую свіжі ціни…" })).toBeVisible();
  open();
  await expect(box).toBeHidden();
  await expect(page.getByText(/у сейфі \$1/)).toBeVisible();
});

test("нові монети: окремий рахунок купує лише після шести перевірок і дає продати вручну", async ({ page, context }) => {
  await context.addInitScript(() => localStorage.setItem("tradbot-prefs-v3", '{"source":"live","language":"uk"}'));
  await play(context, { now: T, bars: () => [], price: (m) => rec.quotePrice(m, T) ?? 0.002 });
  const coin = (id: string, symbol: string) => ({ id, name: symbol, symbol, decimals: 6, usdPrice: 0.002, liquidity: 60_000, firstPool: { createdAt: new Date(Date.now() - 3_600_000).toISOString() }, audit: { devMints: 1 }, stats5m: { numBuys: 40, numSells: 10, priceChange: 4, buyVolume: 9, sellVolume: 3 } });
  const coins = [coin("GoodCoin1111111111111111111111111111111pump", "GOOD"), coin("BadCoin11111111111111111111111111111111pump", "BAD")];
  await context.route("https://api.jup.ag/tokens/**", (r) => r.fulfill({ json: coins }));
  await context.route("https://api.jup.ag/swap/**", (r) => {
    const q = new URL(r.request().url()).searchParams;
    const amount = Number(q.get("amount"));
    return r.fulfill({ json: { outAmount: String(Math.round(coins.some((c) => c.id === q.get("outputMint")) ? amount / 0.00201 : amount * 0.00199)) } });
  });
  await context.route("https://api.rugcheck.xyz/**", (r) => r.fulfill({ json: { mintAuthority: null, token: { supply: 1e15 }, transferFee: { pct: 0 }, graphInsidersDetected: 0, knownAccounts: {}, topHolders: [{ address: "a", owner: "b", pct: 5 }], markets: [{ lp: { lpLockedPct: r.request().url().includes("BadCoin") ? 10 : 100, quoteUSD: 1, baseUSD: 1 } }] } }));
  await page.goto("/overview");
  await begin(page);
  await page.goto("/fresh");
  await page.getByRole("button", { name: /Запустити з/ }).click();
  const lab = page.getByTestId("lab");
  /* The look for coins runs once a minute; a reload starts one at once, as a returning visitor would see. */
  await page.reload();
  await expect(lab.getByRole("listitem").filter({ hasText: "GOOD" })).toBeVisible();
  await lab.getByRole("button", { name: "Перевірки" }).click();
  await expect(lab.getByRole("listitem").filter({ hasText: "BAD" })).toContainText("ліквідність не заблоковано");
  await lab.getByRole("button", { name: /Відкриті/ }).click();
  await lab.getByRole("button", { name: "Продати" }).click();
  await lab.getByRole("button", { name: "Закриті 1" }).click();
  await expect(lab.getByRole("listitem")).toContainText("вручну");
});

/* The first moment of the recording at which the rebound rule buys. */
let R = 0;
let fallen = "";
for (let t = rec.start; t < rec.end && !R; t += 4 * BAR) {
  const now = Math.ceil(t / (4 * BAR)) * 4 * BAR;
  const hit = [...rec.tracks.values()].find((x) => !x.pair.block && x.pair.mint !== SOL_MINT && (rec.feature(x, now)?.drop ?? 0) <= -3);
  if (hit) [R, fallen] = [now, hit.pair.mint];
}
test("наживо: типовий стиль сам купує після різкого падіння", async ({ page, context }) => {
  test.skip(!R, "no such fall in the recording");
  await page.addInitScript(() => localStorage.setItem("tradbot-prefs-v3", '{"source":"live","language":"uk"}'));
  await page.clock.install({ time: R + MIN });
  await play(context, { now: R, bars: history(R), price: (m) => rec.quotePrice(m, R) });
  /* Each trade costs 0.1% here; without a quote the pool would look too costly to buy. */
  await context.route("https://api.jup.ag/swap/**", (r) => {
    const q = new URL(r.request().url()).searchParams;
    const [from, to] = [rec.tracks.get(q.get("inputMint")!), rec.tracks.get(q.get("outputMint")!)];
    const amount = Number(q.get("amount"));
    const out = to ? (amount / 1e6 / (rec.quotePrice(to.pair.mint, R)! * 1.001)) * 10 ** to.pair.decimals : (amount / 10 ** from!.pair.decimals) * rec.quotePrice(from!.pair.mint, R)! * 0.999 * 1e6;
    return r.fulfill({ json: { outAmount: String(Math.round(out)) } });
  });
  await page.goto("/overview");
  await begin(page, "8000");
  await expect.poll(async () => (await saved(page)).positions.find((p) => p.mint === fallen)?.strategy, { timeout: 40_000 }).toBe("rebound");
});

test("ордербук: справжні заявки біля ціни, далекі не показано", async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem("tradbot-prefs-v3", '{"source":"live","language":"uk"}'));
  await page.clock.install({ time: T + MIN });
  await play(context, { now: T, bars: history(T), price: (m) => rec.quotePrice(m, T) });
  await context.route("**/api/books?*", (r) => {
    const p = rec.quotePrice(new URL(r.request().url()).searchParams.get("mint")!, T)!;
    return r.fulfill({ json: { t: T, venues: ["Manifest", "Phoenix"], bids: [{ price: p * 0.99, size: 200 / p, venue: "Manifest" }, { price: p * 0.5, size: 9e5 / p, venue: "Phoenix" }], asks: [{ price: p * 1.01, size: 300 / p, venue: "Manifest" }] } });
  });
  await page.goto("/terminal");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  if (page.viewportSize()!.width < 1100) await page.locator("nav").getByText("Бот", { exact: true }).last().click();
  await page.getByText("Ордербук", { exact: true }).click();
  await expect(page.getByRole("list", { name: "Заявки на купівлю" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("list", { name: "Заявки на продаж" })).toContainText("Manifest");
  await expect(page.getByText("Phoenix: заявки є, але далеко від ціни.")).toBeVisible();
  await expect(page.getByText("OpenBook: для цієї пари заявок немає.")).toBeVisible();
});
