import { LibSQLStore } from "@mastra/libsql";
import { MastraStorageExporter, Observability } from "@mastra/observability";
import { Mastra } from "@mastra/core/mastra";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { resultSchema } from "../../digest.js";
import { inputSchema, runDigest } from "../../recorded.js";

const draft = createStep({
  id: "draft-inbox-digest",
  inputSchema,
  outputSchema: resultSchema,
  execute: ({ inputData }) => runDigest(inputData),
});
export const inboxDigest = createWorkflow({ id: "inboxDigest", inputSchema, outputSchema: resultSchema })
  .then(draft)
  .commit();
export const mastra = new Mastra({
  storage: new LibSQLStore({ id: "studio", url: "file:studio.db" }),
  observability: new Observability({
    configs: { default: { serviceName: "inbox-digest", exporters: [new MastraStorageExporter()] } },
  }),
  workflows: { inboxDigest },
  server: { host: "127.0.0.1", port: Number(process.env.PORT ?? 4111) },
});
