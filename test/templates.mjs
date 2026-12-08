import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../bin/relay-agent.mjs", import.meta.url));
const relay = (cwd, ...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
const name = async dir => JSON.parse(await readFile(join(dir, "package.json"), "utf8")).name;

test("a client agent becomes a library template and seeds the next client's agent", async t => {
  const tmp = await mkdtemp(join(tmpdir(), "relay-templates-"));
  t.after(() => rm(tmp, { recursive: true, force: true }));

  // Acme's agent starts from the built-in starter and picks up local-only files while it is developed.
  const acme = join(tmp, "acme-agents");
  assert.equal(relay(tmp, "init", "acme-agents/agents/pr-gate").status, 0);
  const project = join(acme, "agents/pr-gate");
  assert.equal(await name(project), "pr-gate");
  assert.ok(existsSync(join(project, ".gitignore")));
  for (const file of ["node_modules/x/index.js", "dist/agent.js", ".mastra/output/index.mjs"]) {
    await mkdir(join(project, file, ".."), { recursive: true });
    await writeFile(join(project, file), "");
  }
  await writeFile(join(project, ".env.local"), "COMPOSIO_API_KEY=acme-secret");
  await writeFile(join(project, "studio.db"), "");
  await writeFile(join(project, "policy.ts"), (await readFile(join(project, "policy.ts"), "utf8")) + "\n// improved for Acme\n");

  // Save it into the library from inside the project.
  const library = join(tmp, "relay-agent-templates");
  const saved = relay(project, "template", join(library, "release-gate"));
  assert.equal(saved.status, 0, saved.stderr);
  assert.match(saved.stdout, /check cases\/, fixtures and README.md for client names/);
  const template = join(library, "release-gate");
  assert.equal(await name(template), "release-gate");
  for (const local of ["node_modules", "dist", ".mastra", ".env.local", "studio.db"])
    assert.ok(!existsSync(join(template, local)), local + " must not reach the library");
  assert.ok(existsSync(join(template, ".env.example")));
  assert.match(await readFile(join(template, "policy.ts"), "utf8"), /improved for Acme/);
  assert.notEqual(relay(project, "template", join(library, "release-gate")).status, 0, "Templates are not overwritten");

  // The library is a git repository. Globex's agent starts from a tagged version of the template.
  const git = (...args) => execFileSync("git", args, { cwd: library, stdio: "ignore" });
  git("init", "-q", "-b", "main");
  git("-c", "user.email=t@example.test", "-c", "user.name=T", "add", "-A");
  git("-c", "user.email=t@example.test", "-c", "user.name=T", "commit", "-qm", "Add release-gate");
  git("tag", "v1");
  const globex = join(tmp, "globex-agents");
  const created = relay(tmp, "init", "globex-agents/agents/release-check", "--template", "file://" + library + "//release-gate#v1");
  assert.equal(created.status, 0, created.stderr);
  const copy = join(globex, "agents/release-check");
  assert.equal(await name(copy), "release-check");
  assert.match(await readFile(join(copy, "policy.ts"), "utf8"), /improved for Acme/);
  assert.ok(!existsSync(join(copy, ".git")));

  // A local library folder works too.
  assert.equal(relay(tmp, "init", "globex-agents/agents/from-folder", "--template", template).status, 0);

  // Refusals leave nothing behind.
  assert.notEqual(relay(tmp, "init", "globex-agents/agents/escape", "--template", "file://" + library + "//../x").status, 0);
  assert.notEqual(relay(tmp, "init", "globex-agents/agents/not-a-template", "--template", tmp).status, 0);
  assert.ok(!existsSync(join(globex, "agents/escape")) && !existsSync(join(globex, "agents/not-a-template")));
  assert.notEqual(relay(tmp, "init", "globex-agents/agents/release-check").status, 0, "Existing projects are not overwritten");
});

test("a new client repository is ready to publish", async t => {
  const tmp = await mkdtemp(join(tmpdir(), "relay-repo-"));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  assert.notEqual(relay(tmp, "repo", "acme-agents", "--workflow", "not-a-ref").status, 0);
  const made = relay(tmp, "repo", "acme-agents");
  assert.equal(made.status, 0, made.stderr);
  const repo = join(tmp, "acme-agents");
  const pkg = JSON.parse(await readFile(join(repo, "package.json"), "utf8"));
  assert.deepEqual(pkg.workspaces, ["agents/*"]);
  const kit = JSON.parse(await readFile(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"));
  assert.equal(pkg.devDependencies["@relay/agent-kit"], "github:Automate-DXP/relay-agent-actions#v" + kit.version);
  const starter = JSON.parse(await readFile(fileURLToPath(new URL("../template/package.json", import.meta.url)), "utf8"));
  assert.equal(starter.devDependencies["@relay/agent-kit"], pkg.devDependencies["@relay/agent-kit"], "Starter and repo use the same kit");
  const workflow = await readFile(join(repo, ".github/workflows/relay.yml"), "utf8");
  assert.match(workflow, /uses: Automate-DXP\/relay-agent-actions\/\.github\/workflows\/agent-publish\.yml@agent-publish-v1/);
  assert.match(workflow, /relay-url: \$\{\{ vars\.RELAY_URL \}\}\n/);
  assert.match(workflow, /id-token: write/);
  assert.equal(relay(repo, "init", "agents/pr-gate").status, 0);
  assert.notEqual(relay(tmp, "repo", "acme-agents").status, 0, "Existing work is kept");
});
