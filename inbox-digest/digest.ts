import type { MastraModelConfig } from "@mastra/core/llm";
import { RequestContext } from "@mastra/core/request-context";
import { z } from "zod";
import { digestWriter } from "./agent.js";

export const eventSchema = z.strictObject({ gmailLabel: z.string().trim().min(1).max(225) });
export type DigestEvent = z.infer<typeof eventSchema>;

export const emailSchema = z.object({
  messageId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  sender: z.string().max(500),
  subject: z.string().max(1000),
  preview: z.string().max(2000),
});
export type Email = z.infer<typeof emailSchema>;

// Relay posts what this returns after a releaser approves it. Entries must name the emails they summarise.
export const resultSchema = z.strictObject({
  digest: z.strictObject({
    mailbox: z.string().min(1).max(320),
    entries: z.array(z.strictObject({ messageId: emailSchema.shape.messageId, summary: z.string().min(1).max(300) })).max(10),
  }),
});

// Recorded reads locally and in Relay's checks. Gmail through Relay in a hosted run.
export interface DigestTools {
  mailbox(): Promise<string>;
  /** Newest first. */
  labelled(label: string): Promise<Email[]>;
  /** The IDs Relay has not yet posted or reserved for this workspace and environment, in the order given. */
  unsent(mailbox: string, ids: string[]): Promise<string[]>;
}

export const limit = 10;

/** The oldest unsent labelled emails first, so a backlog drains in order. */
export async function pick(event: DigestEvent, tools: DigestTools) {
  const mailbox = await tools.mailbox();
  const labelled = z.array(emailSchema).parse(await tools.labelled(event.gmailLabel)).reverse();
  const unsent = new Set(await tools.unsent(mailbox, labelled.map(email => email.messageId)));
  return { mailbox, emails: labelled.filter(email => unsent.has(email.messageId)).slice(0, limit) };
}

export function createDigest(model: MastraModelConfig | undefined, tools: DigestTools) {
  const requestContext = new RequestContext();
  if (model !== undefined) requestContext.set("model", model);
  return {
    async run(input: DigestEvent): Promise<z.infer<typeof resultSchema>> {
      const { mailbox, emails } = await pick(eventSchema.parse(input), tools);
      if (!emails.length) return { digest: { mailbox, entries: [] } };
      const generation = await digestWriter.generate(JSON.stringify(emails), { requestContext, maxSteps: 1 });
      const { entries } = resultSchema.shape.digest.pick({ entries: true }).parse(JSON.parse(generation.text));
      // One entry per email, in order. Anything else is a model error, not a digest.
      if (entries.map(e => e.messageId).join() !== emails.map(e => e.messageId).join())
        throw Error("The digest does not match the selected emails.");
      return { digest: { mailbox, entries } };
    },
  };
}
