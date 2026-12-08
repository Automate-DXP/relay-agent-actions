import { LibSQLStore } from "@mastra/libsql";
import { MastraStorageExporter, Observability } from "@mastra/observability";
import { Mastra } from "@mastra/core/mastra";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { createMockModel } from "@mastra/core/test-utils/llm-mock";
import { z } from "zod";
import { createReviewer, resultSchema } from "../../reviewer.js";
import { actionTools } from "../../actions.js";
import { eventSchema } from "../../tools.js";

const inputSchema = z.object({
  event: eventSchema,
  // Recorded cases supply evidence. A hosted live run supplies only the event.
  evidence: z.object({ pr: z.unknown(), ci: z.unknown(), change: z.unknown() }).optional(),
  expected: resultSchema.omit({ recommendation: true }).optional(),
});

const examine = createStep({
  id: "evaluate-release-policy",
  inputSchema,
  outputSchema: resultSchema,
  execute: async ({ inputData }) => {
    const { expected, evidence, event } = inputData;
    const model =
      expected &&
      createMockModel({
        version: "v2",
        mockText: {
          ...expected,
          recommendation:
            expected.disposition === "HOLD"
              ? "Address the findings."
              : "Request release-manager review.",
        },
      });
    const tools = evidence ? {
      async readPullRequest() {
        return evidence.pr;
      },
      async readCommitStatus() {
        return evidence.ci;
      },
      async readChange() {
        return evidence.change;
      },
    } : actionTools();
    return createReviewer(model, tools).run(event);
  },
});
export const releaseReview = createWorkflow({
  id: "releaseReview",
  inputSchema,
  outputSchema: resultSchema,
})
  .then(examine)
  .commit();
export const mastra = new Mastra({
  storage: new LibSQLStore({ id: "studio", url: "file:studio.db" }),
  observability: new Observability({
    configs: {
      default: {
        serviceName: "release-reviewer",
        exporters: [new MastraStorageExporter()],
      },
    },
  }),
  workflows: { releaseReview },
  server: { host: "127.0.0.1", port: Number(process.env.PORT ?? 4111) },
});
