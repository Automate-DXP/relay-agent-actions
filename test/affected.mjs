import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { affected, projects } from "../lib/affected.mjs";

async function repo(files) {
  const dir = await mkdtemp(join(tmpdir(), "relay-affected-"));
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-q");
  git("config", "user.email", "fixture@example.test");
  git("config", "user.name", "Fixture");
  const commit = async (changes) => {
    for (const [path, text] of Object.entries(changes)) {
      await mkdir(dirname(join(dir, path)), { recursive: true });
      await writeFile(join(dir, path), text);
    }
    git("add", "-A");
    git("commit", "-qm", "change");
    return git("rev-parse", "HEAD");
  };
  return { dir, commit: commit, first: await commit(files) };
}

test("a change inside one project rebuilds only that project", async t => {
  const r = await repo({
    "package.json": "{}", "package-lock.json": "{}",
    "agents/my-reviewer/relay.json": "{}", "agents/my-reviewer/policy.ts": "1",
    "agents/urgent-email/relay.json": "{}", "agents/urgent-email/agent.ts": "1",
  });
  t.after(() => rm(r.dir, { recursive: true, force: true }));
  assert.deepEqual(projects(r.dir), ["agents/my-reviewer", "agents/urgent-email"]);

  const own = await r.commit({ "agents/my-reviewer/policy.ts": "2" });
  assert.deepEqual(affected(r.dir, r.first, own), ["agents/my-reviewer"]);

  const shared = await r.commit({ "package-lock.json": '{"changed":true}' });
  assert.deepEqual(affected(r.dir, own, shared), ["agents/my-reviewer", "agents/urgent-email"]);

  const docs = await r.commit({ "agents/README.md": "shared notes" });
  assert.deepEqual(affected(r.dir, shared, docs), ["agents/my-reviewer", "agents/urgent-email"], "uncertain impact rebuilds all");

  assert.deepEqual(affected(r.dir, "0".repeat(40), docs).length, 2, "first push rebuilds all");
  assert.deepEqual(affected(r.dir, "f".repeat(40), docs).length, 2, "unknown base rebuilds all");
  assert.deepEqual(affected(r.dir, docs, docs), [], "no change builds nothing");
});

test("a project at the repository root is the path '.'", async t => {
  const r = await repo({ "relay.json": "{}", "package.json": "{}", "policy.ts": "1" });
  t.after(() => rm(r.dir, { recursive: true, force: true }));
  assert.deepEqual(projects(r.dir), ["."]);
  const next = await r.commit({ "policy.ts": "2" });
  assert.deepEqual(affected(r.dir, r.first, next), ["."]);
});

test("nested client agents and legacy folders are discovered by their full paths", async t => {
  const r = await repo({
    "agents/acme/inbox-digest/relay.json": "{}",
    "agents/acme/pr-gate/relay.json": "{}",
    "agents/globex/inbox-digest/relay.json": "{}",
    "agents/old-reviewer/relay.json": "{}",
  });
  t.after(() => rm(r.dir, { recursive: true, force: true }));
  assert.deepEqual(projects(r.dir), [
    "agents/acme/inbox-digest", "agents/acme/pr-gate", "agents/globex/inbox-digest", "agents/old-reviewer",
  ]);
  const next = await r.commit({ "agents/globex/inbox-digest/agent.ts": "changed" });
  assert.deepEqual(affected(r.dir, r.first, next), ["agents/globex/inbox-digest"]);
});
