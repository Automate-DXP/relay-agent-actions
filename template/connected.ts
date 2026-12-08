import { actionTools } from "./actions.js";
import { createReviewer } from "./reviewer.js";
import { eventSchema } from "./tools.js";

async function main() {
  const [pullRequest, change] = process.argv.slice(2);
  const event = eventSchema.safeParse({ pullRequest, change });
  if (!event.success || process.argv.length !== 4)
    throw Error("Usage: npm run review:connected -- https://github.com/OWNER/REPO/pull/123 CHG-123");
  const tools = actionTools();
  if (!process.env.OPENAI_API_KEY) throw Error("Set OPENAI_API_KEY in .env.local for the report model.");
  const report = await createReviewer(undefined, tools).run(event.data);
  console.log(report.disposition + " · " + report.findings + "\n" + report.recommendation);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Connected review failed");
  process.exitCode = 1;
});
