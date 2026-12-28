import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { buildPrompt, parseAnswer, type Candidate } from "../terminal/analyst";
import type { Proposal } from "../terminal/engine";

const Answer = z.object({
  decisions: z.array(
    z.object({
      id: z.string(),
      action: z.enum(["buy", "sell", "hold"]),
      stop_loss: z.number(),
      take_profit: z.number(),
      confidence: z.number(),
      why: z.string(),
      why_not: z.string(),
      invalidation: z.string(),
    }),
  ),
});

export const claudeReady = () => !!process.env.ANTHROPIC_API_KEY;

/** Asks Claude about the shortlist. Throws on any problem; the caller treats that as "hold". */
export async function claudeProposals(list: Candidate[], account: { equity: number; cash: number; maxTradeUsd: number; marketRegime: string; sideways: boolean }): Promise<Proposal[]> {
  const { system, user } = buildPrompt(list, account, "uk");
  const response = await new Anthropic().beta.messages.parse(
    {
      model: process.env.CLAUDE_MODEL ?? "claude-opus-5-6",
      max_tokens: 16_000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [{ role: "user", content: user }],
      output_config: { effort: "medium", format: zodOutputFormat(Answer) },
    },
    { timeout: 120_000, maxRetries: 1 },
  );
  if (response.stop_reason !== "end_turn" || !response.parsed_output) throw new Error(`no usable answer: ${response.stop_reason}`);
  return parseAnswer(response.parsed_output, list, account.maxTradeUsd);
}
