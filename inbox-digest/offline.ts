import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { runDigest } from "./recorded.js";

const dir = new URL("../cases/", import.meta.url);
const selected = process.argv[2];
const files = (await readdir(dir)).filter(name => name.endsWith(".json")).sort();
const cases = selected ? files.filter(name => name === selected + ".json") : files;
if (!cases.length) throw Error("No matching case. Available: " + files.join(", "));

for (const file of cases) {
  const input = JSON.parse(await readFile(new URL(file, dir), "utf8"));
  console.log("Offline case · " + file.slice(0, -5));
  const result = await runDigest(input);
  assert.deepEqual(result, input.expected);
  const { entries } = result.digest;
  console.log(entries.length ? entries.map(e => "• " + e.summary).join("\n") : "No new emails. Nothing to post.");
}
console.log(cases.length + "/" + cases.length + " offline cases passed");
