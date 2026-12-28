import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { grokProposals } from "@/lib/server/grok";
import { features, pair } from "./helpers";

const list = [{ pair: pair("AAA", { sym: "SECRET-NAME" }), f: features(), spreadPct: 0.1, held: false }];
const account = { equity: 5_000, cash: 5_000, maxTradeUsd: 1_000, marketRegime: "up", sideways: false };
const good = JSON.stringify({ decisions: [{ id: "P1", action: "buy", stop_loss: 0.97, take_profit: 1.06, confidence: 0.7, why: "Тренд.", why_not: "Розігрітий.", invalidation: "Нижче VWAP." }] });
const reply = (text: string, status = "completed", http = 200) => {
  const calls: { url: string; body: string }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => (calls.push({ url, body: String(init.body) }), Response.json({ status, output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text }] }] }, { status: http })));
  return calls;
};
beforeEach(() => vi.stubEnv("XAI_API_KEY", "test"));
afterEach(() => (vi.unstubAllGlobals(), vi.unstubAllEnvs()));

test("Grok gets the same question as Claude, without token names", async () => {
  const calls = reply(good);
  expect((await grokProposals(list, account))[0]).toMatchObject({ mint: "AAA", action: "buy", sizeUsd: 1_000 });
  expect(calls[0].url).toBe("https://api.x.ai/v1/responses");
  expect(JSON.parse(calls[0].body)).toMatchObject({ text: { format: { type: "json_schema" } } });
  expect(calls[0].body).not.toContain("SECRET-NAME");
});
test.each([["a cut answer", '{"decisions":[', "completed", 200], ["an unfinished answer", good, "incomplete", 200], ["a wrong shape", '{"decisions":[{"id":"P1"}]}', "completed", 200], ["an error", good, "completed", 500]])("%s throws, which the cycle treats as no trade", async (_, text, status, http) => {
  reply(text, status, http);
  await expect(grokProposals(list, account)).rejects.toThrow();
});
