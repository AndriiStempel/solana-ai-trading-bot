import { describe, expect, test } from "vitest";
import { BAR, defaults, fit, pull } from "@/lib/client/layout";

describe("terminal layout", () => {
  test("a short window keeps a usable chart by default", () => {
    expect(defaults(513).dock).toBe(154);
    expect(defaults(900).dock).toBe(244);
  });
  test("sizes from a large screen shrink on a small one and never squeeze the chart out", () => {
    const s = fit({ left: 480, right: 640, dock: 900 }, 1_100, 500);
    expect(1_100 - s.left - s.right - 2 * BAR).toBeGreaterThanOrEqual(380);
    expect(500 - s.dock - BAR).toBeGreaterThanOrEqual(220);
  });
  test("a panel folds when pulled far enough, stays folded, and stops at its neighbours", () => {
    const s = fit({}, 1_378, 513);
    expect(pull(s, "left", 90, 1_378, 513)).toBe(0);
    expect(pull(s, "left", 150, 1_378, 513)).toBe(200);
    expect(pull(s, "right", 2_000, 1_378, 513)).toBe(640);
    expect(fit({ left: 0 }, 1_378, 513).left).toBe(0);
  });
});
