// Templates are ordinary agent projects kept in a library: a folder, or a folder in a git repository.
// A new agent starts as a copy and is then changed freely. A finished agent can be saved back as a new template.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { agentName } from "./manifest.mjs";

const builtIn = {
  "release-reviewer": fileURLToPath(new URL("../template/", import.meta.url)),
  "inbox-digest": fileURLToPath(new URL("../inbox-digest/", import.meta.url)),
};
// Never copy installs, build output, local secrets or local Studio data between projects.
const skip = source => {
  const name = basename(source);
  return !["node_modules", "dist", ".mastra", ".git"].includes(name) && !name.startsWith("studio.db") &&
    (!name.startsWith(".env") || name === ".env.example");
};

/**
 * release-reviewer                      the default starter that ships with the kit
 * inbox-digest                          Gmail label to approved Slack digest, also shipped with the kit
 * ./path/to/library/template            a local folder
 * github:OWNER/REPO/PATH[#REF]          a folder in a GitHub repository (uses your git credentials)
 * GIT_URL//PATH[#REF]                   a folder in any git repository
 */
async function fetchTemplate(source, work) {
  if (!source) return builtIn["release-reviewer"];
  if (Object.hasOwn(builtIn, source)) return builtIn[source];
  const github = /^github:([\w.-]+)\/([\w.-]+)\/(.+?)(?:#(.+))?$/.exec(source);
  const git = github ? ["https://github.com/" + github[1] + "/" + github[2] + ".git", github[3], github[4]]
    : /^(.+?\.git|[a-z+]+:\/\/.+?)\/\/(.+?)(?:#(.+))?$/.exec(source)?.slice(1);
  if (!git) return resolve(source);
  const [url, path, ref] = git;
  if (path.split("/").some(part => !part || part === "." || part === "..")) throw Error("Template path must stay inside the repository");
  const clone = join(work, "library");
  execFileSync("git", ["clone", "--quiet", "--depth", "1", ...(ref ? ["--branch", ref] : []), url, clone],
    { stdio: ["ignore", "ignore", "inherit"] });
  return join(clone, path);
}

async function setName(dir, name, packageName = name) {
  const file = join(dir, "package.json");
  const pkg = JSON.parse(await readFile(file, "utf8"));
  await writeFile(file, JSON.stringify({ ...pkg, name: packageName }, null, 2) + "\n");
  const readme = join(dir, "README.md");
  if (existsSync(readme)) await writeFile(readme, (await readFile(readme, "utf8")).replaceAll("__AGENT_NAME__", name));
}

/** Create a project at `path` from a template. The folder name becomes the agent name. */
export async function createProject(path, source) {
  const dir = resolve(path);
  const name = agentName.parse(basename(dir));
  // npm workspace names must be unique, even when two clients use the same Relay agent name.
  const clientDir = dirname(dir);
  const packageName = basename(dirname(clientDir)) === "agents"
    ? "@" + agentName.parse(basename(clientDir)) + "/" + name
    : name;
  await mkdir(dir, { recursive: true });
  if ((await readdir(dir)).length) throw Error(dir + " is not empty");
  const work = await mkdtemp(join(tmpdir(), "relay-template-"));
  try {
    const template = await fetchTemplate(source, work);
    if (!existsSync(join(template, "relay.json")) || !existsSync(join(template, "package.json")))
      throw Error("Not an agent template (needs relay.json and package.json): " + source);
    await cp(template, dir, { recursive: true, filter: skip });
    if (existsSync(join(dir, "gitignore"))) await rename(join(dir, "gitignore"), join(dir, ".gitignore")); // npm drops .gitignore
    await setName(dir, name, packageName);
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  return dir;
}

/** Copy a finished project into a template library folder, named after that folder. */
export async function saveTemplate(project, destination) {
  const dir = resolve(destination);
  const name = agentName.parse(basename(dir));
  if (existsSync(dir) && (await readdir(dir)).length) throw Error(dir + " already exists. Choose a new template name.");
  await cp(resolve(project), dir, { recursive: true, filter: skip });
  await setName(dir, name);
  return dir;
}
