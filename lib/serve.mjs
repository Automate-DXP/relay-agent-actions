// Start a compiled agent bundle on loopback and run its workflow. Used by build verification and the platform runner.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

async function freePort() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  return port;
}

// `env` replaces the parent environment. Callers pass only what the agent may see.
// `quiet` discards agent output, which may contain connector data, instead of forwarding it to the caller's logs.
export async function withBundle(bundle, workflow, { env = {}, quiet = false }, use) {
  const port = await freePort();
  const cwd = await mkdtemp(join(tmpdir(), "relay-agent-"));
  const child = spawn(process.execPath, [join(bundle, "index.mjs")], {
    cwd,
    stdio: ["ignore", quiet ? "ignore" : "inherit", quiet ? "ignore" : "inherit"],
    env: { HOME: cwd, PORT: String(port), TZ: "Europe/Dublin", EMAIL_STUDIO_DB: join(cwd, "studio.db"), ...env },
  });
  const closed = once(child, "close");
  const kill = () => child.kill("SIGKILL");
  process.once("exit", kill);
  try {
    const base = "http://127.0.0.1:" + port + "/api/workflows";
    const signal = AbortSignal.timeout(60000);
    while (true) {
      signal.throwIfAborted();
      if (child.exitCode !== null || child.signalCode) throw Error("Agent exited during startup");
      const response = await fetch(base, { signal }).catch(() => null);
      if (response?.ok && Object.hasOwn(await response.json(), workflow)) break;
      await delay(200);
    }
    return await use(async (inputData, timeout = 30000) => {
      const response = await fetch(base + "/" + workflow + "/start-async", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputData }),
        signal: AbortSignal.timeout(timeout),
      });
      assert.equal(response.status, 200, "Workflow request failed");
      return response.json();
    });
  } finally {
    process.off("exit", kill);
    kill();
    await closed;
    await rm(cwd, { recursive: true, force: true });
  }
}

// Run the recorded suite (or the sample) packaged in a bundle. No credentials are supplied.
export async function verifyBundle(bundle, workflow, sample = false) {
  const suite = sample
    ? [{ input: JSON.parse(await readFile(join(bundle, "relay-sample.json"), "utf8")) }]
    : JSON.parse(await readFile(join(bundle, "relay-suite.json"), "utf8"));
  return withBundle(bundle, workflow, {}, async start => {
    const results = [];
    for (const { input, expected } of suite) {
      if (!sample) assert.ok(Object.keys(expected ?? {}).length, "Each case needs an expected result");
      const run = await start(input);
      assert.equal(run.status, "success", JSON.stringify(run.error));
      if (!sample) assert.partialDeepStrictEqual(run.result, expected);
      results.push({ case: results.length + 1, traceId: run.traceId, ...(sample && { output: run.result }) });
    }
    return results;
  });
}
