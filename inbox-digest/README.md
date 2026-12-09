# Inbox digest

Reads emails with a Gmail label and drafts one Slack digest with a short entry for each. The agent only reads.
Relay posts the digest after a releaser approves it in Fleet.

```sh
npx relay-agent test                           # four recorded cases, no credentials
npx relay-agent test --case nothing-new        # one case
npx relay-agent dev                            # Mastra Studio
npx relay-agent build                          # package and verify the compiled archive
```

Each run lists the newest 50 labelled emails, asks Relay which are still unsent (`unsentMessages` in `relay.ts`) and
summarises the oldest ten of those. Relay holds them while the post awaits approval and marks them sent once Slack
confirms, so the next run picks up where this one stopped. With nothing new, the run completes and nothing is posted.

`digest.ts` picks the emails and checks the model's reply covers exactly those emails, in order. `agent.ts` holds the
model instructions. `actions.ts` maps the reads onto the two Gmail actions in `relay.json`. Each file in `cases/`
holds a mailbox, its labelled emails (newest first), the IDs already posted and the expected digest. The model is
scripted in recorded cases, so they check which emails are chosen.

## In Relay

Register this folder in Fleet for the client's workspace. The client connects Gmail and Slack in **Connections**.
On the agent's **Release** tab, set each environment's Gmail label and Slack channel ID; use a test channel for
staging. **Run with my accounts** previews a digest from your own test mailbox and never posts. A workspace run
proposes a post that you approve or decline under **Release**.

## Try it against a real mailbox

Copy `.env.example` to `.env.local` and fill in a Composio API key, a connected Gmail test account and an OpenAI key.
In Studio, run `inboxDigest` with `{ "event": { "gmailLabel": "Digest" } }`. Locally every labelled email counts as
unsent.
