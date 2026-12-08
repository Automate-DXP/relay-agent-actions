import type { collectEvidence } from "./tools.js";

export function review({ pr, ci, change }: Awaited<ReturnType<typeof collectEvidence>>) {
  const findings: string[] = [];
  if (pr.state !== "open" || pr.draft || pr.base.ref !== "main")
    findings.push("PR is not an open release candidate for main");
  if (change.fields.status.name !== "Approved for release")
    findings.push("change approval pending");
  if (change.fields.customfield_10420 !== pr.html_url)
    findings.push("approval covers another pull request");
  if (change.fields.customfield_10421 !== pr.head.sha)
    findings.push("approval is stale for this commit");
  if (ci.sha !== pr.head.sha) findings.push("CI covers another commit");
  if (ci.total_count !== ci.statuses.length) findings.push("incomplete CI evidence");
  if (ci.state !== "success") findings.push("combined CI status is not successful");
  for (const required of ["ci/build", "ci/regression"]) {
    const matches = ci.statuses.filter(status => status.context === required);
    if (matches.length !== 1 || matches[0].state !== "success")
      findings.push(required + " requires verification");
  }
  return {
    disposition: findings.length ? "HOLD" as const : "READY_FOR_REVIEW" as const,
    findings: findings.join("; ") || "approval and CI match the release candidate",
  };
}
