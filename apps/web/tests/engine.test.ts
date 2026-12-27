import { describe, expect, it } from "vitest";
import * as e from "@/lib/demo/engine";
import { ALL, fromUnits, toUnits } from "@/lib/tokens";
import { priceAt } from "@/lib/market";

const NOW = Date.UTC(2026, 11, 27, 12);
const funded = () => e.deposit(e.emptyState(), "USDC", toUnits("USDC", 1000), NOW);

describe("поповнення", () => {
  it("створює сейф, бере оренду й мережеву комісію лише один раз", () => {
    const s0 = e.emptyState();
    const s1 = funded();
    expect(s1.vault!.USDC).toBe(toUnits("USDC", 1000));
    expect(s0.wallet.SOL - s1.wallet.SOL).toBe(e.VAULT_RENT + e.NETWORK_FEE);
    const s2 = e.deposit(s1, "SOL", toUnits("SOL", 1), NOW);
    expect(s1.wallet.SOL - s2.wallet.SOL).toBe(toUnits("SOL", 1) + e.NETWORK_FEE);
  });
  it("не дає внести більше, ніж є в гаманці", () => {
    expect(() => e.deposit(e.emptyState(), "USDC", toUnits("USDC", 99999), NOW)).toThrow("insufficient_wallet");
  });
  it.each([0, -5, 1.5, NaN])("відхиляє суму %s", (n) => {
    expect(() => e.deposit(e.emptyState(), "USDC", n, NOW)).toThrow("bad_amount");
  });
  it("максимум SOL лишає резерв на комісії", () => {
    const s = e.emptyState();
    expect(e.deposit(s, "SOL", e.maxDeposit(s, "SOL"), NOW).wallet.SOL).toBe(e.WALLET_RESERVE - e.NETWORK_FEE);
  });
});

describe("вивід", () => {
  it("повертає рівно стільки, скільки списано із сейфа", () => {
    const s1 = funded();
    const s2 = e.withdraw(s1, [{ sym: "USDC", units: 400_000_000 }], NOW);
    expect(s2.wallet.USDC - s1.wallet.USDC).toBe(400_000_000);
    expect(s1.vault!.USDC - s2.vault!.USDC).toBe(400_000_000);
  });
  it("не дає вивести більше за баланс сейфа", () => {
    expect(() => e.withdraw(funded(), [{ sym: "USDC", units: 1_000_000_001 }], NOW)).toThrow("insufficient_vault");
  });
  it("працює, коли бот запущений і коли дозвіл минув", () => {
    const s = e.startBot(funded(), NOW);
    expect(e.withdraw(s, [{ sym: "USDC", units: 1 }], NOW + 1).vault!.USDC).toBe(999_999_999);
    expect(e.withdraw(s, [{ sym: "USDC", units: 1 }], NOW + 90 * 86_400_000).vault!.USDC).toBe(999_999_999);
  });
  it.each([true, false])("«Все» спорожнює сейф і зупиняє бота (спершу продати: %s)", (sell) => {
    const s = e.withdrawAll(e.seededState(NOW), sell, NOW);
    expect(ALL.every((sym) => s.vault![sym] === 0)).toBe(true);
    expect(s.running).toBe(false);
    expect(s.costs).toEqual({});
  });
  it("закриття повертає всі токени й оренду", () => {
    const s0 = funded();
    const s = e.closeVault(s0, NOW);
    expect(s.vault).toBeNull();
    expect(s.wallet.USDC).toBe(e.emptyState().wallet.USDC);
    expect(s.wallet.SOL - s0.wallet.SOL).toBe(e.VAULT_RENT - e.NETWORK_FEE);
  });
});

describe("бот", () => {
  const seeded = e.seededState(NOW);
  const trades = seeded.txs.filter((t) => t.kind === "trade");

  it("за 30 днів робить і купівлі, і продажі", () => {
    expect(trades.filter((t) => t.pnl === undefined).length).toBeGreaterThan(5);
    expect(trades.filter((t) => t.pnl !== undefined).length).toBeGreaterThan(5);
  });
  it("жодна купівля не перевищує ліміт угоди чи денний ліміт", () => {
    const byDay = new Map<number, number>();
    for (const t of trades.filter((x) => x.pnl === undefined)) {
      expect(t.usd).toBeLessThanOrEqual(e.DEFAULT_LIMITS.maxTradeUsd + 0.01);
      const d = Math.floor(t.t / 86_400_000);
      byDay.set(d, (byDay.get(d) ?? 0) + t.usd);
    }
    for (const v of byDay.values()) expect(v).toBeLessThanOrEqual(e.DEFAULT_LIMITS.dailyLimitUsd + 0.01);
  });
  it("ніколи не змінює баланс гаманця", () => {
    let s = e.startBot(funded(), NOW);
    const wallet = s.wallet;
    for (let i = 1; i < 300; i++) s = e.botCycle(s, NOW + i * 3_600_000);
    expect(s.wallet).toEqual(wallet);
  });
  it("не торгує після зупинки та після завершення дозволу", () => {
    const stopped = e.stopBot(e.startBot(funded(), NOW), NOW);
    expect(e.botCycle(stopped, NOW + 1)).toBe(stopped);
    const started = e.startBot(funded(), NOW);
    expect(e.botCycle(started, started.permissionUntil)).toBe(started);
  });
  it("баланс сейфа дорівнює сумі всіх операцій у мережі", () => {
    for (const sym of ALL) {
      const sum = seeded.txs.reduce((a, t) => a + t.deltas.filter((d) => d.sym === sym).reduce((x, d) => x + d.units, 0), 0);
      expect(sum).toBe(seeded.vault![sym]);
    }
  });
  it("PnL = реалізований результат + переоцінка відкритих позицій і внесеного SOL", () => {
    const s = e.seededState(NOW);
    const v = e.valuation(s, NOW);
    expect(v.pnl).toBeCloseTo(v.total + s.withdrawnUsd - s.depositedUsd, 6);
    expect(fromUnits("SOL", s.vault!.SOL) * priceAt("SOL", NOW)).toBeLessThanOrEqual(v.free + 1e-9);
  });
});
