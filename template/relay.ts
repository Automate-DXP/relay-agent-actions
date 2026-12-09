// Relay runtime contract, version 1. Agent code names an action and its arguments. Who the call
// runs as is decided outside the agent: by .env.local in development, or by Relay in a hosted run.
// Hosted runs receive RELAY_RUN_URL and a run-scoped RELAY_RUN_TOKEN, and no provider credentials.

export interface RelayTools {
  call(action: string, args: Record<string, unknown>): Promise<unknown>;
}
type Env = Record<string, string | undefined>;

function setting(env: Env, name: string, hint: string) {
  const value = env[name]?.trim();
  if (!value) throw Error("Set " + name + hint);
  return value;
}

/** Local development: each toolkit uses the connected test account named in .env.local. */
export function composioTools(env: Env = process.env): RelayTools {
  const apiKey = setting(env, "COMPOSIO_API_KEY", " in .env.local");
  return {
    async call(action, args) {
      const toolkit = action.split("_")[0];
      const account = setting(env, "COMPOSIO_" + toolkit + "_ACCOUNT_ID", " in .env.local to call " + action);
      const response = await fetch("https://backend.composio.dev/api/v3.1/tools/execute/" + encodeURIComponent(action), {
        method: "POST",
        headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({ connected_account_id: account, arguments: args }),
      });
      if (!response.ok) throw Error(action + " returned HTTP " + response.status);
      const result = await response.json();
      if (result.successful !== true || result.error) throw Error(action + " failed. Check the execution in Composio.");
      const data = result.data?.response_data ?? result.data?.details ?? result.data;
      return typeof data === "string" ? JSON.parse(data) : data;
    },
  };
}

/** Hosted runs: Relay checks the action against relay.json and resolves the account for this run. */
export function hostedTools(env: Env = process.env): RelayTools {
  const url = setting(env, "RELAY_RUN_URL", " (Relay supplies it for hosted runs)");
  const token = setting(env, "RELAY_RUN_TOKEN", " (Relay supplies it for hosted runs)");
  return {
    async call(action, args) {
      const response = await fetch(url + "/tools", {
        method: "POST",
        headers: { authorization: "Bearer " + token, "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({ action, arguments: args }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(body.error ?? action + " was refused (HTTP " + response.status + ")");
      return body.data;
    },
  };
}

export function runtimeTools(env: Env = process.env): RelayTools {
  return env.RELAY_RUN_URL ? hostedTools(env) : composioTools(env);
}

/**
 * For digest agents: the Gmail message IDs, in the order given, that this workspace and environment have not yet
 * posted or reserved. Personal runs and local development return every ID. Return the posted entries as
 * `{ digest: { mailbox, entries: [{ messageId, summary }] } }`; Relay posts at most ten after approval.
 */
export async function unsentMessages(mailbox: string, ids: string[], env: Env = process.env): Promise<string[]> {
  if (!env.RELAY_RUN_URL) return ids;
  const response = await fetch(env.RELAY_RUN_URL + "/unsent", {
    method: "POST",
    headers: { authorization: "Bearer " + setting(env, "RELAY_RUN_TOKEN", ""), "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({ mailbox, ids }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(body.error ?? "Relay refused the unsent check (HTTP " + response.status + ")");
  return body.ids;
}

/** A Mastra model setting. Hosted runs reach the model through Relay with the run token. */
export function relayModel<T extends `${string}/${string}`>(id: T, env: Env = process.env) {
  if (!env.RELAY_RUN_URL) return id;
  return { id, url: env.RELAY_RUN_URL + "/model/v1", apiKey: setting(env, "RELAY_RUN_TOKEN", ""), api: "chat" as const };
}
