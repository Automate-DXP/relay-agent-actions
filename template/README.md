# Release readiness reviewer

Run these from this folder after installing the repository's dependencies.
None of them need provider or model credentials.

```sh
npx relay-agent test                       # all seven recorded cases
npx relay-agent test --case ci-regression  # one case
npx relay-agent dev                        # Mastra Studio
npx relay-agent build                      # package and verify the compiled archive
```

`test` prints the PR, commit and Jira reads for each case, followed by the
disposition. Edit the required contexts in `policy.ts` to remove
`ci/regression` and rerun the regression case. The scripted report now
disagrees with the policy and the command fails. Restore the check to pass.

In Studio, open the `releaseReview` workflow and paste
`cases/ci-regression.json` as the input. Omit its `expected` field and set
`OPENAI_API_KEY` to exercise the model against the same recorded evidence.

Each file in `cases/` holds the event, recorded evidence and expected policy
output. `relay.json` declares the workflow, the connections and actions the
agent may use, the live input fields Fleet asks for, and the recorded
evaluations. `agent.ts` holds the model instructions. `policy.ts` holds the
release rules. `actions.ts` maps the reviewer's three reads onto declared
actions.

## Try it against real accounts

In a Composio development project, create GitHub and Jira auth configs and
connect a test account to each. Copy `.env.example` to `.env.local` and fill in
the API key, both connected account IDs and an OpenAI key. Then run:

```sh
npm run review:connected -- https://github.com/OWNER/REPO/pull/123 CHG-123
```

The example expects GitHub commit status contexts `ci/build` and
`ci/regression`, and Jira fields `customfield_10420` (PR URL) and
`customfield_10421` (approved SHA). Map these in `actions.ts`, `tools.ts` and
`policy.ts` for your project.

## Release

Push to the tracked branch. Your repository's Relay workflow builds the
changed projects and uploads them to Relay, which reruns the recorded cases.
Fleet then shows the verified candidate with its commit and digest. Hosted
runs use the accounts Relay resolves for the run, never `.env.local`.
