// Decide which projects in a repository need a new build between two commits.
import { execFileSync } from "node:child_process";
import { posix } from "node:path";

const git = (cwd, args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const lines = text => text.split("\n").filter(Boolean);

// Every committed relay.json marks a project. "." is a project at the repository root.
export function projects(repo, rev = "HEAD") {
  return lines(git(repo, ["ls-tree", "-r", "--name-only", rev]))
    .filter(path => path === "relay.json" || path.endsWith("/relay.json"))
    .map(path => posix.dirname(path))
    .sort();
}

// A change inside a project folder rebuilds that project. Any other change (lockfile, shared
// package, workspace config) could affect every project, so all of them rebuild. With no usable
// base (first push, force push, unknown commit) everything rebuilds.
export function affected(repo, base, head = "HEAD") {
  const all = projects(repo, head);
  if (!base || /^0+$/.test(base)) return all;
  try { git(repo, ["cat-file", "-e", base + "^{commit}"]); } catch { return all; }
  const changed = lines(git(repo, ["diff", "--name-only", base, head]));
  if (all.includes(".")) return changed.length ? all : [];
  const owner = path => all.find(dir => path.startsWith(dir + "/"));
  if (changed.some(path => !owner(path))) return all;
  return all.filter(dir => changed.some(path => owner(path) === dir));
}
