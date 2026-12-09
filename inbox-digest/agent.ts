import { Agent } from "@mastra/core/agent";
import type { MastraModelConfig } from "@mastra/core/llm";
import { relayModel } from "./relay.js";

export const digestWriter = new Agent({
  id: "digest-writer",
  name: "Inbox digest writer",
  model: ({ requestContext }) =>
    requestContext.get<"model", MastraModelConfig | undefined>("model") ?? relayModel("openai/gpt-4o-mini"),
  instructions: [
    "You receive a JSON array of emails with messageId, sender, subject and preview.",
    'Reply with only a JSON object: {"entries":[{"messageId":"…","summary":"…"}]}.',
    "Write one entry per email, in the same order, copying each messageId exactly.",
    "Each summary is one line under 200 characters: who it is from, what it is about, and any requested action or date.",
    "Use only facts from the email. Do not include links, email addresses, phone numbers or account numbers.",
  ].join("\n"),
});
