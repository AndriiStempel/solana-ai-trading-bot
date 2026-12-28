import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { claudeProposals } from "@/lib/server/claude";
import { features, pair } from "./helpers";

const list = [{ pair: pair("AAA", { sym: "SECRET-NAME" }), f: features(), spreadPct: 0.1, held: false }];
const account = { equity: 5_000, cash: 5_000, maxTradeUsd: 1_000, marketRegime: "up", sideways: false };
const decision = { id: "P1", action: "buy", stop_loss: 0.97, take_profit: 1.06, confidence: 0.7, why: "Тренд 1 ATR.", why_not: "Рух уже розігрітий.", invalidation: "Нижче VWAP." };
const reply = (text: string, stop_reason = "end_turn") => {
  const calls: Request[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push(new Request(url, init));
    return Response.json({ id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [{ type: "text", text }], stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
  });
  return calls;
};
beforeEach(() => vi.stubEnv("ANTHROPIC_API_KEY", "test"));
afterEach(() => (vi.unstubAllGlobals(), vi.unstubAllEnvs()));

test("asks with a schema and without token names, and reads the answer", async () => {
  const calls = reply(JSON.stringify({ decisions: [decision] }));
  expect((await claudeProposals(list, account))[0]).toMatchObject({ mint: "AAA", action: "buy", sizeUsd: 1_000, why: "Тренд 1 ATR." });
  const body = await calls[0].text();
  expect(JSON.parse(body)).toMatchObject({ model: "claude-opus-5-6", output_config: { format: { type: "json_schema" } } });
  expect(body).not.toContain("SECRET-NAME");
});
test.each([["a refusal", JSON.stringify({ decisions: [decision] }), "refusal"], ["a cut answer", '{"decisions":[', "max_tokens"], ["text instead of JSON", "Buy now!", "end_turn"], ["a wrong shape", '{"decisions":[{"id":"P1"}]}', "end_turn"]])("%s throws, which the cycle treats as no trade", async (_, text, stop) => {
  reply(text, stop);
  await expect(claudeProposals(list, account)).rejects.toThrow();
});
