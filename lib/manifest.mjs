// relay.json is the author contract. Version 1 is the original shape plus optional `relay` and `input`.
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { z } from "zod";

export const agentName = z.string().regex(/^[a-z][a-z0-9-]{0,79}$/);
const file = z.string().regex(/^(?:[\w-]+\/)*[\w-]+\.json$/);
const action = z.string().regex(/^[A-Z][A-Z0-9_]*$/);

export const manifest = z.object({
  relay: z.literal(1).default(1),
  workflow: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]*$/),
  requiredConnections: z.array(agentName),
  allowedActions: z.array(action),
  sample: file,
  evaluations: z.array(z.object({ input: file, expected: z.record(z.string(), z.unknown()) })).min(1),
  // Fields an operator supplies for a live run. The platform starts the workflow with { event: <values> }.
  input: z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), z.object({
    label: z.string().min(1).max(120),
    pattern: z.string().max(500).optional(),
    example: z.string().max(500).optional(),
  })).optional(),
});

export async function readManifest(dir) {
  return manifest.parse(JSON.parse(await readFile(join(dir, "relay.json"), "utf8")));
}

// The agent name is the package name without its scope, or the folder name.
export async function projectName(dir) {
  const pkg = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
  return agentName.parse(pkg.name ? pkg.name.replace(/^@[^/]+\//, "") : basename(dir));
}
