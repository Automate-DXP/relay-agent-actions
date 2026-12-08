import { runtimeTools, type RelayTools } from "./relay.js";
import { eventSchema, type ReviewTools } from "./tools.js";

// Map the reviewer's reads onto the actions declared in relay.json. Locally, `runtimeTools()` uses
// the test accounts in .env.local. In a hosted run, Relay chooses the account for each call.
export function actionTools(relay: RelayTools = runtimeTools()): ReviewTools {
  function target(url: string) {
    const [, owner, repo, , number] = new URL(eventSchema.shape.pullRequest.parse(url)).pathname.split("/");
    return { owner, repo, pull_number: Number(number) };
  }
  return {
    readPullRequest(url) {
      return relay.call("GITHUB_GET_A_PULL_REQUEST", target(url));
    },
    readCommitStatus(url, commit) {
      const { owner, repo } = target(url);
      return relay.call("GITHUB_GET_THE_COMBINED_STATUS_FOR_A_SPECIFIC_REFERENCE", {
        owner, repo, ref: commit, per_page: 100,
      });
    },
    readChange(key) {
      return relay.call("JIRA_GET_ISSUE", {
        issue_id_or_key: key,
        fields: ["status", "customfield_10420", "customfield_10421"],
        update_history: false,
      });
    },
  };
}
