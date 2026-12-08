// Compile a project, package its Mastra output with the manifest cases, and verify the extracted archive.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { projectName, readManifest } from "./manifest.mjs";
import { verifyBundle } from "./serve.mjs";

const run = (cmd, args, cwd) =>
  execFileSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, COPYFILE_DISABLE: "1" } });

export async function sha256File(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

// npm runs a package script with every ancestor node_modules/.bin on PATH, so this works in
// a standalone repository, an npm or pnpm workspace, and Relay's own checkout.
export function runScript(dir, script, args = []) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  run(npm, ["run", "--silent", script, ...(args.length ? ["--", ...args] : [])], dir);
}

/**
 * @param {string} dir project directory containing relay.json
 * @param {{ commit?: string, out?: string }} options `out` receives <name>.tar.gz and manifest.json
 */
export async function buildProject(dir, { commit = "local", out } = {}) {
  dir = resolve(dir);
  if (!/^(?:[a-f0-9]{40}|local)$/.test(commit)) throw Error("Expected a 40-character commit SHA");
  const spec = await readManifest(dir);
  const agent = await projectName(dir);
  await access(join(dir, spec.sample));
  runScript(dir, "build:agent");
  const output = join(dir, ".mastra/output");
  const cases = [];
  for (const fixture of spec.evaluations)
    cases.push({ input: JSON.parse(await readFile(join(dir, fixture.input), "utf8")), expected: fixture.expected });
  await writeFile(join(output, "relay-suite.json"), JSON.stringify(cases));
  await copyFile(join(dir, spec.sample), join(output, "relay-sample.json"));
  await copyFile(join(dir, "relay.json"), join(output, "relay.json"));
  const identity = { agent, workflow: spec.workflow, commit };
  await writeFile(join(output, "relay-build.json"), JSON.stringify(identity));

  const target = resolve(out ?? join(dir, ".mastra/relay-release"));
  await mkdir(dirname(target), { recursive: true });
  const staging = await mkdtemp(target + "-");
  try {
    const archive = join(staging, agent + ".tar.gz");
    run("tar", ["--exclude=.env*", "--exclude=.npmrc", "-czf", archive, "."], output);
    const release = {
      ...identity,
      requiredConnections: spec.requiredConnections,
      sha256: await sha256File(archive),
      runtime: { node: process.version, platform: process.platform, arch: process.arch },
    };
    await writeFile(join(staging, "manifest.json"), JSON.stringify(release) + "\n");
    const unpacked = join(staging, "verification");
    await mkdir(unpacked);
    run("tar", ["-xzf", archive, "-C", unpacked], dir);
    const results = await verifyBundle(unpacked, spec.workflow);
    console.log(spec.workflow + " passed " + results.length + " compiled workflow cases");
    await rm(unpacked, { recursive: true });
    await rm(target, { recursive: true, force: true });
    await rename(staging, target);
    console.log(agent + " verified " + release.sha256 + " at " + target);
    return { ...release, directory: target };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
