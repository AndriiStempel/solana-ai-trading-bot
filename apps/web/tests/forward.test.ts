import { deflateRawSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { parse, plan, unzip } from "../lib/forward/data";
import { grid, HOUR, simulate, type Bar } from "../lib/forward/sim";

const T0 = Date.UTC(2026, 10, 1);
/** Hourly candles that wobble a little, with given closes from hour `at` on. */
const bars = (n: number, at: number, closes: number[], base = 100): Bar[] => {
  let last = base;
  return Array.from({ length: n }, (_, i) => {
    const o = last;
    const c = i < at ? base * (1 + (i % 2 ? 0.002 : -0.002)) : closes[Math.min(i - at, closes.length - 1)];
    last = c;
    return { t: T0 + i * HOUR, o, h: Math.max(o, c), l: Math.min(o, c), c };
  });
};
const sol = { sym: "SOL", cost: 0, bars: bars(300, 999, []) };

describe("ideas on new prices", () => {
  const run = (closes: number[], cost = 0.001, start = 150) => simulate(grid([sol, { sym: "X", cost, bars: bars(300, 200, closes) }]), "current", T0 + start * HOUR);
  test("buys the fall, sells after 24 hours and pays costs both ways", () => {
    const r = run([95, ...Array(23).fill(96), 97]);
    expect(r.trades[0]).toMatchObject({ sym: "X", side: 1, from: T0 + 201 * HOUR, to: T0 + 225 * HOUR });
    expect(r.trades[0].share).toBeCloseTo(97 / 95 - 1 - 0.002, 6);
    expect(r.total).toBeCloseTo(r.trades[0].share * 0.1, 6);
  });
  test("a stop counts as a loss", () => {
    const r = run([95, 94, 80, 80]);
    expect(r.trades[0].share).toBeLessThan(-0.1);
    expect(r.wins).toBe(0);
  });
  test("nothing before the start counts", () => expect(run([95, 96, 97], 0.001, 210).trades).toHaveLength(0));
  test("later candles do not change a trade that is already closed", () => {
    const all = [95, ...Array(24).fill(96), 97, 60, 61, 70];
    const whole = run(all).trades[0];
    const cut = simulate(grid([{ ...sol, bars: sol.bars.slice(0, 227) }, { sym: "X", cost: 0.001, bars: bars(227, 200, all) }]), "current", T0 + 150 * HOUR).trades[0];
    expect(cut).toEqual(whole);
  });
});

describe("price archive", () => {
  test("reads a zip and both time units", () => {
    const csv = "open_time,open\n1798416000000000,1,2,0.5,1.5,9\n1798419600000,1.5,2,1,1.2,9\n";
    const body = deflateRawSync(Buffer.from(csv));
    const name = Buffer.from("a.csv");
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt16LE(name.length, 26);
    const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(body.length, 20); dir.writeUInt16LE(name.length, 28);
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt32LE(30 + name.length + body.length, 16);
    expect(parse(unzip(Buffer.concat([local, name, body, dir, name, end]))).map((b) => [b.t, b.c])).toEqual([[1798416000000, 1.5], [1798419600000, 1.2]]);
  });
  test("whole months come in one file once it is out", () => {
    expect(plan(Date.UTC(2026, 10, 29), Date.UTC(2027, 0, 9, 3)).slice(0, 4).map((f) => f.date)).toEqual(["2026-11-29", "2026-11-30", "2026-12", "2027-01-01"]);
    expect(plan(Date.UTC(2026, 11, 1), Date.UTC(2027, 0, 3)).every((f) => f.every === "daily")).toBe(true);
  });
});
