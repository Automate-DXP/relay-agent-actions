#!/usr/bin/env node
import { existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { affected } from "../lib/affected.mjs";
import { buildProject, runScript } from "../lib/build.mjs";
import { readManifest } from "../lib/manifest.mjs";
import { verifyBundle } from "../lib/serve.mjs";
import { createRepo } from "../lib/repo.mjs";
import { createProject, saveTemplate } from "../lib/template.mjs";

const usage = `relay-agent repo <path> [--workflow <ref>]
                                             Set up a new client repository with the publish workflow
relay-agent init <path> [--template <source>]
                                             Create a project. Sources: release-reviewer (default), inbox-digest,
                                             ./library/folder, github:OWNER/REPO/PATH[#REF], GIT_URL//PATH[#REF]
relay-agent template [path] <library/name>   Save a finished project into a template library
relay-agent test [path] [--case <name>]      Run the recorded cases (no credentials)
relay-agent dev [path]                       Open Mastra Studio
relay-agent eval [path]                      Run the model against recorded evidence (needs a model key)
relay-agent build [path] [--commit <sha>] [--out <dir>]
                                             Package and verify the compiled archive
relay-agent verify <bundle> [--sample]       Run a packaged archive's recorded suite
relay-agent affected --base <sha> [--head <sha>]
                                             List project folders to rebuild, as JSON
A project is the nearest folder containing relay.json, or the path you give.`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    case: { type: "string" }, commit: { type: "string" }, out: { type: "string" },
    base: { type: "string" }, head: { type: "string" }, sample: { type: "boolean" }, help: { type: "boolean" },
    template: { type: "string" }, workflow: { type: "string" },
  },
});
const [command, target] = positionals;

function project(path) {
  if (path) {
    const dir = resolve(path);
    if (!existsSync(join(dir, "relay.json"))) throw Error("No relay.json in " + dir);
    return dir;
  }
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    if (existsSync(join(dir, "relay.json"))) return dir;
    if (existsSync(join(dir, ".git")) || dirname(dir) === dir)
      throw Error("Run this inside an agent project or pass its path.");
  }
}

async function init(path) {
  if (!path) throw Error("Usage: relay-agent init <path> [--template <source>]");
  const dir = await createProject(path, values.template);
  const where = relative(process.cwd(), dir) || ".";
  console.log("Created " + where + (values.template ? " from " + values.template : "") +
    "\nInstall dependencies, then run: cd " + where + " && npx relay-agent test");
}

async function main() {
  if (values.help || !command) return console.log(usage);
  if (command === "init") return init(target);
  if (command === "repo") {
    if (!target) throw Error("Usage: relay-agent repo <path> [--workflow <ref>]");
    const dir = await createRepo(target, { workflow: values.workflow });
    const where = relative(process.cwd(), dir) || ".";
    return console.log("Created " + where + "\nNext: cd " + where + " && npm install && npx relay-agent init agents/<client>/<agent>" +
      "\nSet the RELAY_URL GitHub variable to Relay's address so pushes upload builds.");
  }
  if (command === "template") {
    const [, first, second] = positionals;
    if (!first) throw Error("Usage: relay-agent template [path] <library/name>");
    const saved = await saveTemplate(project(second ? first : undefined), second ?? first);
    return console.log("Saved template " + relative(process.cwd(), saved) +
      "\nBefore committing, check cases/, fixtures and README.md for client names, data and account IDs." +
      "\nThen run npx relay-agent test in the template folder.");
  }
  if (command === "test") return runScript(project(target), "test", values.case ? [values.case] : []);
  if (command === "dev") {
    const dir = project(target);
    const spec = await readManifest(dir);
    console.log("Open workflow " + spec.workflow + " and use " + spec.sample + " as input.");
    return runScript(dir, "studio");
  }
  if (command === "eval") return runScript(project(target), "eval");
  if (command === "build") return buildProject(project(target), { commit: values.commit, out: values.out });
  if (command === "verify") {
    if (!target) throw Error("Usage: relay-agent verify <bundle>");
    const { workflow } = await readManifest(target);
    const results = await verifyBundle(resolve(target), workflow, values.sample);
    // The platform reads this line. Keep its format stable.
    console.log("RELAY_EVALUATION " + JSON.stringify(results));
    return console.log(workflow + " passed " + results.length + " compiled workflow cases");
  }
  if (command === "affected") return console.log(JSON.stringify(affected(process.cwd(), values.base, values.head)));
  throw Error("Unknown command " + command + "\n" + usage);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
