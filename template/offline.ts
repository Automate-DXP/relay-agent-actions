import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createMockModel } from "@mastra/core/test-utils/llm-mock";
import { createReviewer } from "./reviewer.js";

const dir = new URL("../cases/", import.meta.url);
const selected = process.argv[2];
const files = (await readdir(dir)).filter(name => name.endsWith(".json")).sort();
const cases = selected ? files.filter(name => name === selected + ".json") : files;
if (!cases.length) throw Error("No matching case. Available: " + files.join(", "));

for (const file of cases) {
  const fixture = JSON.parse(await readFile(new URL(file, dir), "utf8"));
  const { event, evidence, expected } = fixture;
  const checks: string[] = [];
  const model = createMockModel({
    version: "v2",
    mockText: {
      ...expected,
      recommendation: expected.disposition === "HOLD"
        ? "Address the findings." : "Request release-manager review.",
    },
  });
  const reviewer = createReviewer(model, {
    async readPullRequest(url) {
      assert.equal(url, evidence.pr.html_url);
      checks.push("GitHub PR " + url);
      return evidence.pr;
    },
    async readCommitStatus(url, commit) {
      assert.equal(url, evidence.pr.html_url);
      assert.equal(commit, evidence.pr.head.sha);
      checks.push("GitHub CI for " + commit);
      return evidence.ci;
    },
    async readChange(key) {
      assert.equal(key, evidence.change.key);
      checks.push("Jira change " + key);
      return evidence.change;
    },
  });
  console.log("Offline case · " + file.slice(0, -5));
  const result = await reviewer.run(event);
  assert.deepEqual(checks, [
    "GitHub PR " + event.pullRequest,
    "GitHub CI for " + evidence.pr.head.sha,
    "Jira change " + event.change,
  ]);
  assert.equal(result.disposition, expected.disposition);
  assert.equal(result.findings, expected.findings);
  console.log(checks.join("\n") + "\n" + result.disposition + " · " + result.findings + "\n" + result.recommendation);
}
console.log(cases.length + "/" + cases.length + " offline cases passed");
