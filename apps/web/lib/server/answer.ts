import { z } from "zod";

/** What a model must answer, one item per pair. */
export const Answer = z.object({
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
