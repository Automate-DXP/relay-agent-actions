import { z } from "zod";

export const eventSchema = z.strictObject({
  pullRequest: z.string().regex(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/),
  change: z.string().regex(/^[A-Z][A-Z0-9_]*-[1-9]\d*$/),
});
export type ReviewEvent = z.infer<typeof eventSchema>;

// The caller supplies recorded reads locally and tenant-scoped reads in a worker.
export interface ReviewTools {
  readPullRequest(url: string): Promise<unknown>;
  readCommitStatus(url: string, commit: string): Promise<unknown>;
  readChange(key: string): Promise<unknown>;
}

const sha = z.string().regex(/^[0-9a-f]{40}$/);
const pullRequest = z.object({
  html_url: eventSchema.shape.pullRequest,
  head: z.object({ sha }),
  base: z.object({ ref: z.string() }),
  state: z.string(),
  draft: z.boolean(),
});
const commitStatus = z.object({
  sha, state: z.string(), total_count: z.number().int().nonnegative(),
  statuses: z.array(z.object({ context: z.string(), state: z.string() })),
});
const jiraChange = z.object({
  key: eventSchema.shape.change,
  fields: z.object({
    status: z.object({ name: z.string() }),
    customfield_10420: z.string().nullish(),
    customfield_10421: z.string().nullish(),
  }),
});

export async function collectEvidence(event: ReviewEvent, tools: ReviewTools) {
  const pr = pullRequest.parse(await tools.readPullRequest(event.pullRequest));
  if (pr.html_url !== event.pullRequest) throw Error("Unexpected GitHub PR");
  const ci = commitStatus.parse(await tools.readCommitStatus(event.pullRequest, pr.head.sha));
  const change = jiraChange.parse(await tools.readChange(event.change));
  if (change.key !== event.change) throw Error("Unexpected Jira change");
  return { pr, ci, change };
}
