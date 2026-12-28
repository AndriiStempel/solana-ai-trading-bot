import { z } from "zod";
import { buildPrompt, parseAnswer, type Candidate } from "../terminal/analyst";
import type { Proposal } from "../terminal/engine";
import { Answer } from "./answer";

export const grokReady = () => !!process.env.XAI_API_KEY;

type Reply = { status?: string; output?: { type: string; content?: { type: string; text?: string }[] }[] };

/** Asks Grok the same question as Claude and reads the answer the same way. Throws on any problem; the caller treats that as "hold". */
export async function grokProposals(list: Candidate[], account: Parameters<typeof buildPrompt>[1] & { maxTradeUsd: number }): Promise<Proposal[]> {
  const { system, user } = buildPrompt(list, account, "uk");
  const res = await fetch("https://api.x.ai/v1/responses", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.XAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.GROK_MODEL ?? "grok-4.7",
      store: false,
      input: [{ role: "system", content: system }, { role: "user", content: user }],
      text: { format: { type: "json_schema", name: "decisions", schema: z.toJSONSchema(Answer), strict: true } },
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  const reply = (await res.json()) as Reply;
  const text = reply.output?.filter((o) => o.type === "message").flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text;
  if (reply.status !== "completed" || !text) throw new Error(`no usable answer: ${reply.status}`);
  return parseAnswer(Answer.parse(JSON.parse(text)), list, account.maxTradeUsd);
}
