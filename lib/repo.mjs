// Scaffold a client's agent repository: an npm workspace of agents/* plus Relay's publish workflow.
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

// The ref Relay approves in RELAY_PUBLISH_WORKFLOWS, and where the kit is installed from until it is on npm.
export const defaultWorkflow = "Automate-DXP/relay-agent-actions/.github/workflows/agent-publish.yml@agent-publish-v1";
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
export const kitDependency = "github:Automate-DXP/relay-agent-actions#v" + version;
// npm reads overrides only at the repository root. Newer Mastra deployers build bundles that do not start with the
// starters' @mastra/core, so the root pins the versions Relay runs. The starter's package.json is the one source.
const { overrides } = JSON.parse(readFileSync(new URL("../template/package.json", import.meta.url), "utf8"));

// Relay's address comes from the RELAY_URL GitHub variable (set once for the organisation), so the generated
// workflow is the same for every client. Without it, pushes still build and test agents but upload nothing.
export async function createRepo(path, { workflow = defaultWorkflow } = {}) {
  const dir = resolve(path);
  if (!/^[\w.-]+\/[\w.-]+\/\.github\/workflows\/[\w.-]+\.ya?ml@[\w./-]+$/.test(workflow))
    throw Error("Expected --workflow OWNER/REPO/.github/workflows/FILE.yml@REF");
  await mkdir(dir, { recursive: true });
  // An empty folder or a fresh clone (only .git) is fine. Anything else might be someone's work.
  if ((await readdir(dir)).some(name => name !== ".git")) throw Error(dir + " is not empty");
  const files = {
    "package.json": JSON.stringify({ private: true, workspaces: ["agents/*"],
      devDependencies: { "@relay/agent-kit": kitDependency }, overrides }, null, 2) + "\n",
    ".gitignore": "node_modules/\ndist/\n.mastra/\n.env*\n!.env.example\nstudio.db*\n",
    ".node-version": "24\n",
    ".github/workflows/relay.yml": `# Builds changed agents on each push to main and uploads them to Relay. Relay reruns the recorded
# tests before Fleet shows a build. Run it manually with "all" to rebuild every agent.
name: Relay
on:
  push:
    branches: [main]
  workflow_dispatch:
    inputs:
      all:
        type: boolean
        default: false
permissions:
  contents: read
  id-token: write
jobs:
  relay:
    uses: ${workflow}
    with:
      relay-url: \${{ vars.RELAY_URL }}
      all: \${{ inputs.all == true }}
`,
    "README.md": `# Relay agents

One folder per agent under \`agents/\`. Requires Node 24.

\`\`\`sh
npm install
npx relay-agent init agents/<name> [--template github:Automate-DXP/relay-agent-templates/<template>#<tag>]
npm install
cd agents/<name> && npx relay-agent test
\`\`\`

Commit \`package-lock.json\`: publishing installs with \`npm ci\`. Set the \`RELAY_URL\` variable (organisation or
repository) to Relay's address; until then pushes build and test agents without uploading them. Push to \`main\` to publish. A Relay admin registers each agent folder in Fleet once
(**Publish from a repository**). Never commit \`.env.local\` or real client data in \`cases/\`.
`,
  };
  for (const [name, text] of Object.entries(files)) {
    await mkdir(join(dir, name, ".."), { recursive: true });
    await writeFile(join(dir, name), text, { flag: "wx" });
  }
  if (!existsSync(join(dir, "agents"))) await mkdir(join(dir, "agents"));
  return dir;
}
