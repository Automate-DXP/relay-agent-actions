import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mastra, releaseReview } from "./src/mastra/index.js";

if (!process.env.OPENAI_API_KEY) throw Error("Set OPENAI_API_KEY to evaluate the model against recorded evidence.");
const project = new URL("../", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("relay.json", project), "utf8"));
try {
  for (const fixture of manifest.evaluations) {
    const {event,evidence} = JSON.parse(await readFile(new URL(fixture.input, project), "utf8"));
    const run = await (await releaseReview.createRun()).start({inputData:{event,evidence}});
    if (run.status !== "success") throw Error("Evaluation failed for " + fixture.input);
    assert.partialDeepStrictEqual(run.result,fixture.expected);
    console.log("Passed " + fixture.input);
  }
} finally {
  await mastra.shutdown();
}
