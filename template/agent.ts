import { Agent } from "@mastra/core/agent";
import type { MastraModelConfig } from "@mastra/core/llm";
import { relayModel } from "./relay.js";

export const releaseReviewer = new Agent({
  id: "release-reviewer",
  name: "Release readiness reviewer",
  model: ({ requestContext }) =>
    requestContext.get<"model", MastraModelConfig | undefined>("model") ?? relayModel("openai/gpt-4o-mini"),
  instructions: [
    "Explain the supplied release decision in a JSON object.",
    "Copy the disposition and findings verbatim.",
    'For HOLD, set recommendation to "Address the findings."',
    'For READY_FOR_REVIEW, set recommendation to "Request release-manager review."',
  ].join("\n"),
});
