# @relay/agent-kit

Create, test and package Relay agents in your team's own repository.

## Set up a client repository

```sh
npx --package github:Automate-DXP/relay-agent-actions#v0.1.6 relay-agent repo agentsdxp
cd agentsdxp && git init && npm install
npx relay-agent init agents/acme/inbox-digest --template inbox-digest && npm install
```

AutomatedXP keeps client agents in one private repository, `Automate-DXP/agentsdxp`, with one folder per client under
`agents/`. Each agent is a project inside that client’s folder. For example, `agents/acme/inbox-digest/` and
`agents/birch/inbox-digest/` are separate projects. The kit gives them distinct npm names
(`@acme/inbox-digest` and `@birch/inbox-digest`). In Fleet, register each full path as `inbox-digest` in its
own client's workspace.

`repo` writes the npm workspace, `.gitignore` and `.github/workflows/relay.yml`, which reads Relay's address
from the `RELAY_URL` GitHub variable. Pass `--workflow` to point at a different approved publish workflow ref.

The generated `package.json` pins `@mastra/deployer` and `@mastra/server` in `overrides`. A fresh install otherwise
picks newer versions whose bundles do not start with the starters' `@mastra/core`, and the build check fails with
`ERR_PACKAGE_PATH_NOT_EXPORTED`. Keep the pins until you raise `@mastra/core` with them.

## Set up a repository by hand

One repository can hold many agents, one per folder. A single agent at the
repository root also works; Relay records its path as `.`.

```sh
mkdir team-agents && cd team-agents && git init
npm init -y
npm pkg set 'workspaces[0]=agents/*/*'
npm install -D github:Automate-DXP/relay-agent-actions#v0.1.6
npm pkg set overrides.@mastra/deployer=1.87.0 overrides.@mastra/server=1.87.0
npx relay-agent init agents/acme/my-reviewer
npm install
cd agents/acme/my-reviewer && npx relay-agent test
```

Each project declares its own dependencies and TypeScript settings. For an existing flat repository,
add `agents/*/*` to the root workspaces and keep `agents/*` for any projects still at the old paths.
When moving an agent, keep its package name, refresh the root lockfile with `npm install`, and update the
existing agent's **Source** folder in Fleet before the move reaches its tracked branch.

## Template library

Keep AutomatedXP's proven agents in a library repository, one folder per template. Start a client's agent from one,
then change it freely:

```sh
npx relay-agent init agents/acme/pr-gate --template github:Automate-DXP/relay-agent-templates/release-gate#v3
npx relay-agent init agents/acme/pr-gate --template ../relay-agent-templates/release-gate   # a local checkout
npx relay-agent init agents/acme/pr-gate --template https://git.example.com/lib.git//release-gate#v3
```

Without `--template`, `init` uses the built-in release reviewer starter. `--template inbox-digest` uses the built-in
Gmail-to-Slack digest starter: it reads a Gmail label, asks Relay which emails are unsent and drafts a digest that
Relay posts after a releaser approves it. To grow the library, save a finished agent
as a new template, then remove client data from it before committing:

```sh
cd agents/acme/pr-gate && npx relay-agent template ../../../../relay-agent-templates/release-gate-v2
```

`template` never copies `node_modules`, build output, `.env.local` or Studio data. It does copy `cases/` and fixtures,
which a template needs for its tests, so review them for client names, data and account IDs.

## Commands

Run them in a project folder, or pass the folder as the first argument.

| Command | What it does | Credentials |
| --- | --- | --- |
| `relay-agent repo <path> [--workflow ref]` | New client repository with the publish workflow | None |
| `relay-agent init <path> [--template source]` | New project from the starter or a library template | None |
| `relay-agent template [path] <library/name>` | Save a project as a template | None |
| `relay-agent test [--case name]` | Recorded cases with scripted model replies | None |
| `relay-agent dev` | Mastra Studio | None for recorded input |
| `relay-agent eval` | The model against recorded evidence | Model key |
| `relay-agent build [--commit sha] [--out dir]` | Compiles, packages and reruns the recorded suite against the extracted archive. Prints the SHA-256 | None |
| `relay-agent verify <bundle> [--sample]` | Recorded suite against an extracted archive | None |
| `relay-agent affected --base <sha>` | JSON list of project folders to rebuild | None |

`affected` treats any change outside a project folder, such as a lockfile or
shared package, as affecting every project.

## The contract

`relay.json` (version 1) declares the Mastra workflow, the connections and
actions the agent may use, the sample, the recorded evaluations and the live
`input` fields Fleet asks an operator for. A recorded case starts the workflow
with `{ event, evidence, expected }`. A hosted live run starts it with
`{ event }`, where `event` holds the `input` values. The workflow returns a JSON
object; Fleet shows its top-level fields.

Agent code calls `runtimeTools().call(action, args)` and `relayModel(id)` from
the starter's `relay.ts`. Locally they use `.env.local`. In a hosted run Relay
supplies `RELAY_RUN_URL` and a run-scoped `RELAY_RUN_TOKEN`. Relay checks each
action against `relay.json`, picks the account for the run and calls the model.
The agent never receives provider or model keys. The archive does not depend
on this package at runtime.

## Release

Add `.github/workflows/relay.yml` (see Relay's agent guide). On each push to the
tracked branch it builds the affected projects with no secrets, then a
separate job uploads each archive to Relay. Relay reruns the recorded suite
before Fleet shows the build as a candidate.
