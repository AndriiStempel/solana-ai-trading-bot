import { expect, test, type Page } from "@playwright/test";

const PAGES = ["/", "/account", "/market", "/market/jup", "/bot", "/history", "/settings"];

const total = async (page: Page) => Number((await page.getByTestId("total").innerText()).replace(/[^\d,]/g, "").replace(",", "."));
const dialog = (page: Page) => page.getByRole("dialog");

/** An account with the bot off, so that only the test moves the balance. */
async function emptyAccount(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Почати з порожнього рахунку" }).click();
}
async function openAccount(page: Page) {
  await page.getByRole("link", { name: "Рахунок" }).filter({ visible: true }).click();
}
async function deposit(page: Page, token: "SOL" | "USDC", amount: string) {
  await page.getByRole("button", { name: "Поповнити" }).click();
  await dialog(page).getByRole("button", { name: token }).first().click();
  await dialog(page).getByLabel("Сума").fill(amount);
  await dialog(page).getByRole("button", { name: "Далі" }).click();
  await dialog(page).getByRole("button", { name: "Перейти до підпису" }).click();
}

for (const path of PAGES) {
  test(`${path}: без помилок і без горизонтального прокручування`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(path);
    await expect(page.locator("h1")).toBeAttached();
    await expect(page.getByText("Демо: гаманець, ціни та угоди вигадані")).toBeVisible();
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test("баланс зростає лише після остаточного підтвердження, потім усе виводиться", async ({ page }) => {
  await emptyAccount(page);
  await openAccount(page);
  await deposit(page, "USDC", "1000");
  await dialog(page).getByRole("button", { name: "Підписати" }).click();
  await expect(dialog(page).getByText("Баланс зміниться лише після останнього кроку")).toBeVisible();
  await expect(page.getByText("Створіть свій сейф")).toBeAttached();
  await dialog(page).getByRole("button", { name: "Готово" }).click();
  await expect.poll(() => total(page)).toBe(1000);

  await page.getByRole("button", { name: "Вивести" }).click();
  await dialog(page).getByRole("button", { name: "Все" }).click();
  await dialog(page).getByRole("button", { name: "Далі" }).click();
  await dialog(page).getByRole("button", { name: "Перейти до підпису" }).click();
  await dialog(page).getByRole("button", { name: "Підписати" }).click();
  await dialog(page).getByRole("button", { name: "Готово" }).click();
  await expect.poll(() => total(page)).toBe(0);
});

test("відхилений підпис і збій мережі не змінюють баланс", async ({ page }) => {
  await emptyAccount(page);
  await page.getByRole("switch", { name: /Наступна транзакція не пройде/ }).click();
  await openAccount(page);
  await deposit(page, "SOL", "1");
  await dialog(page).getByRole("button", { name: "Відхилити" }).click();
  await expect(dialog(page).getByText("Нічого не змінилося")).toBeVisible();
  await dialog(page).getByRole("button", { name: "Спробувати ще раз" }).click();
  await dialog(page).getByRole("button", { name: "Перейти до підпису" }).click();
  await dialog(page).getByRole("button", { name: "Підписати" }).click();
  await expect(dialog(page).getByText("Кошти залишилися на місці")).toBeVisible();
  await expect(page.getByText("Створіть свій сейф")).toBeAttached();
});

test("завелика сума не проходить далі", async ({ page }) => {
  await emptyAccount(page);
  await openAccount(page);
  await page.getByRole("button", { name: "Поповнити" }).click();
  await dialog(page).getByLabel("Сума").fill("9999");
  await expect(dialog(page).getByText("Доступно")).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: "Далі" })).toBeDisabled();
});

test("запущений бот додає рішення, зупинений не додає", async ({ page }) => {
  await page.clock.install();
  await page.goto("/bot");
  await expect(page.getByText("Бот працює").filter({ visible: true }).first()).toBeVisible();
  const count = () => page.evaluate(() => JSON.parse(localStorage.getItem("tradbot-demo-v1")!).counter as number);
  const before = await count();
  await page.clock.runFor(13_000);
  expect(await count()).toBeGreaterThan(before);
  await page.getByRole("button", { name: "Зупинити" }).click();
  await dialog(page).getByRole("button", { name: "Перейти до підпису" }).click();
  await dialog(page).getByRole("button", { name: "Підписати" }).click();
  await page.clock.runFor(5000);
  await expect(dialog(page).getByText("Бота зупинено").first()).toBeVisible();
  const stopped = await count();
  await page.clock.runFor(40_000);
  expect(await count()).toBe(stopped);
});

test("ліміт угоди не може перевищити денний", async ({ page }) => {
  await page.goto("/bot");
  await page.getByLabel("Одна купівля").fill("5000");
  await expect(page.getByText("Не більше за денний ліміт")).toBeVisible();
  await expect(page.getByRole("button", { name: "Зберегти ліміти" })).toBeDisabled();
});

test("мова перемикається й запам'ятовується", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
});
