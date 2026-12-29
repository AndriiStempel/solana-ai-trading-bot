import { expect, test, type Page } from "@playwright/test";

const PAGES = ["/", "/overview", "/terminal", "/fresh", "/account", "/results", "/history", "/devnet", "/settings"];
const phone = (page: Page) => page.viewportSize()!.width < 1100;
const dialog = (page: Page) => page.getByRole("dialog");
const amount = (text: string) => Number(text.replace(/[^\d,]/g, "").replace(",", "."));

/** Runs against the recorded market, so nothing here depends on the network. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.getItem("tradbot-prefs-v3") ?? localStorage.setItem("tradbot-prefs-v3", '{"source":"replay","language":"uk"}'));
});
async function emptyAccount(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Порожній рахунок" }).click();
  await page.getByRole("button", { name: "Стерти все?" }).click();
  await page.goto("/account");
}
/** The default account starts with no trades. This one has traded the whole recorded week. */
async function wholeWeek(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Показати весь тиждень" }).click();
  await expect(page.getByText("Показано торгівлю за весь тиждень запису.")).toBeVisible();
}
async function money(page: Page, name: "Поповнити" | "Вивести", value: string) {
  await page.getByRole("main").getByRole("button", { name }).click();
  await dialog(page).getByLabel("Сума").fill(value);
  await dialog(page).getByRole("button", { name: "Далі" }).click();
  await dialog(page).getByRole("button", { name: "Підписати" }).click();
  await dialog(page).getByRole("button", { name: "Готово" }).click();
}

/** The page of new coins is the only one that reads live data, so it gets one made-up coin here. */
test.beforeEach(({ context }) => context.route("https://api.jup.ag/tokens/**", (r) => r.fulfill({ json: [{ id: "So1anaTestCoin1111111111111111111111111pump", name: "Test", symbol: "TESTCOIN", decimals: 6, usdPrice: 0.000002, liquidity: 1_800, launchpad: "pump.fun", firstPool: { createdAt: new Date().toISOString() }, stats5m: { numBuys: 12, numSells: 28 }, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, devMints: 16_054 } }] })));
test("нові монети: видно ознаки шахрайства і тиск продавців, купити нічого не можна", async ({ page }) => {
  await page.goto("/fresh");
  const row = page.getByRole("list", { name: "Нові монети" }).getByRole("listitem");
  await expect(row).toContainText("TESTCOIN");
  await expect(row).toContainText(/творець штампує монети \(16.054\)/);
  await expect(row).toContainText("40 угод, продажів 70%");
  await expect(row.getByRole("button")).toHaveCount(0);
});

for (const path of PAGES) {
  test(`${path}: без помилок і без горизонтального прокручування`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test("графік, пошук серед 200 пар, індикатори та радар", async ({ page }) => {
  await page.goto("/terminal");
  await expect(page.getByTestId("chart").locator("canvas").first()).toBeVisible();
  if (phone(page)) await page.getByRole("link", { name: "Пари", exact: true }).click();
  await expect(page.getByTestId("pairs").getByRole("listitem")).toHaveCount(200);
  await page.getByLabel("Пошук пари").fill("jup");
  await page.getByTestId("pairs").getByRole("button").filter({ hasText: /^\d*JUP/ }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("JUP");
  await page.getByRole("button", { name: "RSI", exact: true }).click();
  await page.getByRole("button", { name: "1h", exact: true }).click();
  await expect(page.getByRole("button", { name: "1h", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "1m", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Радар" }).click();
  await expect(page.locator('canvas[data-scene="radar"]')).toBeVisible();
});

test("час іде, рахунок переживає перезавантаження, пауза зупиняє запис", async ({ page }) => {
  await page.goto("/terminal");
  const clock = page.getByTestId("clock");
  const first = await clock.innerText();
  await expect(clock).not.toHaveText(first);
  await page.getByRole("button", { name: "Пауза запису" }).click();
  const paused = await clock.innerText();
  await page.waitForTimeout(1500);
  await expect(clock).toHaveText(paused);
  await page.reload();
  await page.getByRole("button", { name: "Пауза запису" }).click();
  const minutes = (x: string) => { const [h, m] = /(\d+):(\d+)/.exec(x)!.slice(1).map(Number); return h * 60 + m; };
  expect(minutes(await clock.innerText())).toBeGreaterThanOrEqual(minutes(paused));
});

test("поповнення і вивід рухають рівно ту саму суму", async ({ page }) => {
  await emptyAccount(page);
  await expect(page.getByTestId("total")).toContainText("0,00");
  await money(page, "Поповнити", "1 000");
  await expect(page.getByTestId("total")).toContainText(/1.000,00/);
  await money(page, "Вивести", "250,5");
  await expect.poll(async () => amount(await page.getByTestId("total").innerText())).toBe(749.5);
  await page.reload();
  await expect(page.getByTestId("total")).toContainText("749,50");
});

test("завелику суму не можна надіслати", async ({ page }) => {
  await emptyAccount(page);
  await page.getByRole("main").getByRole("button", { name: "Поповнити" }).click();
  for (const bad of ["10001", "-5", "abc", "0"]) {
    await dialog(page).getByLabel("Сума").fill(bad);
    await expect(dialog(page).getByRole("button", { name: "Далі" })).toBeDisabled();
  }
});

test("«Стоп» видно на кожній сторінці, він зупиняє бота і закриває все", async ({ page }) => {
  await wholeWeek(page);
  for (const path of PAGES.slice(1)) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Стоп", exact: true })).toBeInViewport();
  }
  await page.goto("/account");
  await page.getByRole("button", { name: "Пауза запису" }).click();
  await page.getByRole("button", { name: "Стоп", exact: true }).click();
  await page.getByRole("button", { name: /Не відкривати нові угоди/ }).click();
  await expect(page.getByRole("button", { name: "Запустити" })).toBeVisible();
  const stop = page.getByRole("button", { name: "Стоп", exact: true });
  if (await stop.isVisible()) {
    await stop.click();
    await page.getByRole("button", { name: /Закрити все/ }).click();
  }
  await expect(page.getByText("Відкритих позицій немає")).toBeVisible();
});

test("вивести все працює, поки бот торгує", async ({ page }) => {
  await wholeWeek(page);
  await page.goto("/account");
  await page.getByRole("main").getByRole("button", { name: "Вивести" }).click();
  await dialog(page).getByRole("button", { name: "Усе", exact: true }).first().click();
  await dialog(page).getByRole("button", { name: "Далі" }).click();
  await dialog(page).getByRole("button", { name: "Підписати" }).click();
  await dialog(page).getByRole("button", { name: "Готово" }).click();
  await expect(page.getByTestId("total")).toContainText("0,00");
});

test("ліміти перевіряються і зберігаються", async ({ page }) => {
  await page.goto("/settings");
  const field = page.getByLabel("Найбільша угода");
  await field.fill("999999");
  await expect(page.getByRole("button", { name: "Зберегти" })).toBeDisabled();
  await field.fill("250");
  await page.getByRole("button", { name: "Зберегти" }).click();
  await expect(page.getByText("Ліміти збережено.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Найбільша угода")).toHaveValue("250");
  const sideways = page.getByRole("switch", { name: /Угоди в русі вбік/ });
  await expect(sideways).not.toBeChecked();
  await sideways.check();
  await page.getByRole("button", { name: "Зберегти" }).click();
  await expect(page.getByText("Ліміти збережено.")).toBeVisible();
  await page.reload();
  await expect(sideways).toBeChecked();
});

test("на сторінці перевірки таймлайн, підсумок на $100, рядок про довгу перевірку і угоди за EMA 9", async ({ page }) => {
  const { days, long } = await (await page.request.get("/experiment.json")).json();
  await page.goto("/results");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Перевірка на минулих цінах");
  const x = await (await page.request.get("/crossing.json")).json();
  const rules = page.getByTestId("crossing");
  await expect(rules.getByRole("region").locator("tbody tr")).toHaveCount(x.trades.length);
  await expect(rules.getByText("січень 2025 – листопад 2026")).toBeVisible();
  const uk = (n: number) => n.toFixed(2).replace(".", ",");
  await expect(page.getByRole("definition").first()).toHaveText(`$${uk(days.at(-1).value / 100)}`);
  await expect(page.getByText(`Довга перевірка, січень 2025 – травень 2026: бот −${Math.round(-100 * long.rebound.ret)}%, SOL −${Math.round(-100 * long.rebound.hold)}%.`)).toBeVisible();
});

test("менше руху: сторінка показує той самий стан без анімації", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/terminal");
  if (phone(page)) await page.getByRole("link", { name: "Бот", exact: true }).click();
  await expect(page.getByTestId("phase")).toBeVisible();
  await page.getByRole("button", { name: "Пауза запису" }).click();
  await page.waitForTimeout(1200);
  const shot = () => page.locator("canvas[data-scene]").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const a = await shot();
  await page.waitForTimeout(700);
  expect(await shot()).toBe(a);
});

test("гаманець: підключення, баланс, відключення, жодного запиту на підпис", async ({ page }) => {
  await page.route("**/api/balance?*", (r) => r.fulfill({ json: { SOL: 1.2345, USDC: 67.8 } }));
  await page.addInitScript(() => {
    const calls: string[] = [];
    Object.assign(window, { calls });
    const account = { address: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin", publicKey: new Uint8Array(32), chains: ["solana:mainnet"], features: [] };
    const wallet = {
      version: "1.0.0", name: "Phantom", icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=", chains: ["solana:mainnet"], accounts: [],
      features: {
        "standard:connect": { version: "1.0.0", connect: async () => (calls.push("connect"), { accounts: [account] }) },
        "standard:disconnect": { version: "1.0.0", disconnect: async () => void calls.push("disconnect") },
        "standard:events": { version: "1.0.0", on: () => () => {} },
        "solana:signTransaction": { version: "1.0.0", signTransaction: async () => (calls.push("SIGN"), []) },
      },
    };
    const register = ({ register }: { register: (w: unknown) => void }) => register(wallet);
    window.addEventListener("wallet-standard:app-ready", (e) => register((e as CustomEvent).detail));
    window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register }));
  });
  await page.goto("/terminal");
  await page.getByRole("button", { name: "Підключити гаманець" }).click();
  await dialog(page).getByRole("button", { name: "Phantom" }).click();
  await expect(dialog(page).getByText("9xQe…VFin")).toBeVisible();
  await expect(dialog(page).getByText("1,2345")).toBeVisible();
  await expect(dialog(page).getByText("67,8")).toBeVisible();
  await dialog(page).getByRole("button", { name: "Відключити" }).click();
  await expect(dialog(page).getByRole("button", { name: "Phantom" })).toBeVisible();
  await dialog(page).getByText("Журнал запитів до гаманця: 2").click();
  await expect(dialog(page).getByRole("listitem").filter({ hasText: "запит адреси" })).toContainText("дозволено");
  await expect(dialog(page).getByRole("listitem").filter({ hasText: "відключення" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { calls: string[] }).calls)).toEqual(["connect", "disconnect"]);
});

test("пари стоять від найвищої оцінки до найнижчої", async ({ page }) => {
  await page.goto("/terminal");
  if (phone(page)) await page.getByRole("link", { name: "Пари", exact: true }).click();
  const scores = await page.getByTestId("pairs").getByRole("button").locator("span:first-child:not(span span)").evaluateAll((xs) => xs.map((x) => x.textContent));
  const top = scores.slice(0, 48).map(Number);
  expect(top.every((n) => Number.isFinite(n))).toBe(true);
  expect(top).toEqual([...top].sort((a, b) => b - a));
});

test("сейф показує стрес-тест, а журнал аргумент проти угоди", async ({ page }) => {
  await wholeWeek(page);
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: /впадуть на 20%/ })).toBeVisible();
  await page.goto("/history");
  await page.getByRole("button", { name: "Журнал рішень" }).click();
  await page.getByRole("listitem").filter({ hasText: "Купив" }).first().getByRole("button").click();
  await expect(page.getByText("Проти:").first()).toBeVisible();
  await expect(page.getByText(/збиток до/).first()).toBeVisible();
});

test("новий рахунок починає з нуля, без угод у минулому", async ({ page }) => {
  await page.goto("/overview");
  await page.getByRole("button", { name: "Пауза запису" }).click();
  await expect(page.getByRole("region", { name: "Закриті угоди" }).getByRole("listitem")).toHaveCount(0);
  await expect(page.getByTestId("profit")).toHaveText("$0,00");
  await page.getByRole("link", { name: "Перевірка на минулих тижнях" }).click();
  await expect(page.getByText("Тримати SOL")).toBeVisible();
});

test("бот стартує сам під час візиту, а «Стоп» діє до кінця візиту", async ({ page, context }) => {
  await page.goto("/overview");
  await expect(page.getByText("Бот запустився і торгує на записі ринку.")).toBeVisible();
  await expect(page.getByText(/^0 з 18$/)).toBeAttached();
  await page.getByRole("button", { name: "×300" }).click();
  await expect(page.getByText(/^[1-9]\d* з 18$/)).toBeAttached({ timeout: 15_000 });
  await page.getByRole("button", { name: "Стоп", exact: true }).click();
  await page.getByRole("button", { name: /Не відкривати нові угоди/ }).click();
  await expect(page.getByRole("button", { name: "Запустити", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Запустити", exact: true })).toBeVisible();
  const next = await context.newPage();
  await next.goto("/overview");
  await expect(next.getByRole("button", { name: "Стоп", exact: true })).toBeVisible();
  await expect(next.getByRole("button", { name: "Запустити", exact: true })).toHaveCount(0);
});

test("огляд: період змінює прибуток, угода веде на графік, гаманець під рукою", async ({ page }) => {
  await wholeWeek(page);
  await page.goto("/overview");
  await page.getByRole("button", { name: "Пауза запису" }).click();
  const profit = page.getByTestId("profit");
  await expect(profit).toContainText("$");
  const all = await profit.innerText();
  await page.getByRole("button", { name: "1Д", exact: true }).click();
  await expect(profit).not.toHaveText(all);
  await page.getByRole("main").getByRole("button", { name: /Підключити гаманець/ }).click();
  await expect(dialog(page)).toContainText("Гаманець Solana");
  await page.keyboard.press("Escape");
  const deals = page.getByRole("region", { name: "Закриті угоди" }).getByRole("listitem");
  await expect(deals).toHaveCount(6);
  await deals.first().getByRole("link").click();
  await expect(page).toHaveURL(/terminal/);
});

test("розміри панелей: тягнуться, згортаються, запам'ятовуються і повертаються", async ({ page }) => {
  test.skip(phone(page), "на телефоні кожна панель має свій екран");
  await page.setViewportSize({ width: 1378, height: 611 });
  await page.goto("/terminal");
  const chart = page.getByTestId("chart");
  const size = async () => (await chart.boundingBox())!;
  await expect(chart).toBeVisible();
  const start = await size();
  expect(start.height).toBeGreaterThan(180);
  const drag = async (name: string, dx: number, dy: number) => {
    const b = (await page.getByRole("separator", { name }).boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 6 });
    await page.mouse.up();
  };
  await drag("Висота панелі угод", 0, 50);
  await expect.poll(async () => (await size()).height).toBeCloseTo(start.height + 50, 0);
  await drag("Ширина панелі бота", 60, 0);
  await expect.poll(async () => (await size()).width).toBeCloseTo(start.width + 60, 0);
  await drag("Ширина списку пар", -260, 0);
  await expect(page.getByTestId("pairs")).toBeHidden();
  const wide = await size();
  await expect.poll(async () => (await chart.locator("canvas").first().boundingBox())!.width).toBeGreaterThan(wide.width * 0.8);
  await page.reload();
  await expect.poll(async () => (await size()).width).toBeCloseTo(wide.width, 0);
  await page.getByRole("separator", { name: "Ширина списку пар" }).press("Enter");
  await expect(page.getByTestId("pairs")).toBeVisible();
  for (const name of ["Ширина панелі бота", "Висота панелі угод"]) await page.getByRole("separator", { name }).dblclick();
  await expect.poll(size).toEqual(start);
});

test("структура ринку вмикається на графіку, стиль зберігається в налаштуваннях", async ({ page }) => {
  await page.goto("/terminal");
  const smc = page.getByRole("button", { name: "SMC", exact: true });
  await smc.click();
  await expect(smc).toHaveAttribute("aria-pressed", "true");
  if (phone(page)) await page.getByRole("link", { name: "Бот", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Структура ринку" })).toBeVisible();
  await page.goto("/settings");
  const style = page.getByRole("button", { name: /^Сміливий тренд/ });
  await expect(style).toHaveAttribute("aria-pressed", "false");
  await style.click();
  await expect(page.getByLabel("Угод на день")).toHaveValue("48");
  await page.getByRole("button", { name: /^Відскок/ }).click();
  await expect(page.getByLabel("Позицій одночасно")).toHaveValue("5");
  await page.getByRole("button", { name: "Зберегти" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Відскок/ })).toHaveAttribute("aria-pressed", "true");
});

test("головна: гаманець можна підключити одразу", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Підключити гаманець" }).click();
  await expect(dialog(page).getByText("Витратити ваші кошти сайт не може")).toBeVisible();
  await expect(dialog(page).getByRole("link", { name: phone(page) ? /Відкрити/ : /Встановити Phantom/ }).filter({ visible: true }).first()).toBeVisible();
});

test("новий відвідувач бачить англійську і може вибрати російську", async ({ page }) => {
  test.slow();
  await page.addInitScript(() => sessionStorage.getItem("once") ?? (sessionStorage.setItem("once", "1"), localStorage.setItem("tradbot-prefs-v3", '{"source":"replay"}')));
  const words = () => page.evaluate(() => {
    const names = [...document.querySelectorAll("[aria-label],[placeholder],[title]")].flatMap((e) => ["aria-label", "placeholder", "title"].map((k) => e.getAttribute(k) ?? ""));
    return `${document.body.innerText}\n${names.join("\n")}`;
  });
  for (const url of PAGES) {
    await page.goto(url);
    await page.waitForTimeout(500);
    expect((await words()).replaceAll("Русский", "").match(/.*[а-яіїєґ].*/i)?.[0], url).toBeUndefined();
  }
  await expect(page.getByRole("button", { name: "Українська" })).toHaveCount(0);
  await page.getByRole("button", { name: "Русский" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  for (const url of PAGES) {
    await page.goto(url);
    await page.waitForTimeout(500);
    const text = await words();
    expect(text.match(/.*[іїєґ].*/i)?.[0], url).toBeUndefined();
    expect(text, url).toMatch(/[а-я]/);
  }
});

test("таймлайн показує кожен день від виходу Opus 5.6, і мінусові теж", async ({ page }) => {
  const { days } = await (await page.request.get("/experiment.json")).json();
  await page.goto("/results");
  const items = page.getByRole("list", { name: "Дні перевірки" }).getByRole("listitem");
  await expect(items).toHaveCount(days.length);
  for (const [i, d] of days.entries()) await expect(items.nth(i)).toContainText(d.pnl > 0 ? "+" : "−");
  await expect(items.first()).toContainText("21");
  await expect(page.getByText(/а не Opus 5\.6/)).toBeVisible();
});

test("порівняння ідей: угоди, частка плюсів і мінусовий результат видно", async ({ page }) => {
  const row = (id: string, total: number, closed: number, wins: number) => ({ id, total, drawdown: 0.1, closed, wins, open: 0 });
  await page.route("**/api/forward", (r) => r.fulfill({ json: { start: Date.UTC(2026, 11, 29), to: Date.UTC(2027, 0, 20), hold: 0.031, ideas: [row("current", -0.042, 31, 14), row("deep", 0.012, 4, 3), row("month", 0, 0, 0)] } }));
  await page.goto("/results");
  const rows = page.getByRole("region").or(page.locator("section")).filter({ hasText: "Ідеї на нових цінах" }).getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("31 зі 100");
  await expect(rows.nth(0)).toContainText("45%");
  await expect(rows.nth(0)).toContainText("−4,20%");
  await expect(rows.nth(2)).toContainText("–");
});

test("тестовий сейф: видно, що мережа відхилила, без гаманця нічого підписати не можна", async ({ page }) => {
  await page.goto("/devnet");
  const steps = page.getByRole("listitem");
  await expect(steps.filter({ hasText: "Чужий гаманець намагався вивести кошти" })).toContainText("відмовлено");
  await expect(steps.filter({ hasText: "Власник вивів усе" }).getByRole("link")).toHaveAttribute("href", /cluster=devnet$/);
  await expect(page.getByText("Зі справжніми грошима цей контракт не запущено.")).toBeVisible();
  await expect(page.getByLabel("Сума в SOL")).toHaveCount(0);
});
