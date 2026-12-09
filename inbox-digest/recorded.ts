import { createMockModel } from "@mastra/core/test-utils/llm-mock";
import { z } from "zod";
import { actionTools } from "./actions.js";
import { createDigest, emailSchema, eventSchema, resultSchema, type DigestTools } from "./digest.js";

// Recorded cases supply the mailbox, labelled emails (newest first) and the IDs Relay has already posted.
// A hosted live run supplies only the event.
export const inputSchema = z.object({
  event: eventSchema,
  evidence: z.object({ mailbox: z.email(), messages: z.array(emailSchema), sent: z.array(z.string()).default([]) }).optional(),
  expected: resultSchema.optional(),
});

export function recordedTools(evidence: NonNullable<z.infer<typeof inputSchema>["evidence"]>): DigestTools {
  return {
    async mailbox() { return evidence.mailbox; },
    async labelled() { return evidence.messages; },
    async unsent(_, ids) { return ids.filter(id => !evidence.sent.includes(id)); },
  };
}

/** One workflow run. With `expected`, the model is scripted, so the case checks which emails are picked. */
export function runDigest(input: z.infer<typeof inputSchema>) {
  const { event, evidence, expected } = inputSchema.parse(input);
  const model = expected && createMockModel({ version: "v2", mockText: { entries: expected.digest.entries } });
  return createDigest(model, evidence ? recordedTools(evidence) : actionTools()).run(event);
}
