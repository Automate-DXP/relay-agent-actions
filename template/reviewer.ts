import type { MastraModelConfig } from "@mastra/core/llm";
import { RequestContext } from "@mastra/core/request-context";
import { releaseReviewer } from "./agent.js";
import { z } from "zod";
import { review } from "./policy.js";
import { collectEvidence, eventSchema, type ReviewEvent, type ReviewTools } from "./tools.js";

export const resultSchema = z.strictObject({
  disposition: z.enum(["HOLD", "READY_FOR_REVIEW"]),
  findings: z.string().min(1),
  recommendation: z.enum(["Address the findings.", "Request release-manager review."]),
});

export function createReviewer(model: MastraModelConfig | undefined, tools: ReviewTools) {
  const requestContext = new RequestContext();
  if (model !== undefined) requestContext.set("model", model);
  return {
    agent: releaseReviewer,
    async run(input: ReviewEvent) {
      const evidence = await collectEvidence(eventSchema.parse(input), tools);
      const decision = review(evidence);
      const generation = await releaseReviewer.generate(JSON.stringify(decision), { requestContext, maxSteps: 1 });
      const report = resultSchema.parse(JSON.parse(generation.text));
      const recommendation = decision.disposition === "HOLD"
        ? "Address the findings." : "Request release-manager review.";
      if (report.disposition !== decision.disposition || report.findings !== decision.findings ||
          report.recommendation !== recommendation)
        throw Error("Report disagrees with release policy: " + JSON.stringify(decision));
      return report;
    },
  };
}
