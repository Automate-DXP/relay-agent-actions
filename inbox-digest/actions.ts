import { z } from "zod";
import { runtimeTools, unsentMessages, type RelayTools } from "./relay.js";
import type { DigestTools } from "./digest.js";

const page = z.object({
  messages: z.array(z.object({
    messageId: z.string().optional(), id: z.string().optional(),
    subject: z.string().nullish(), sender: z.string().nullish(),
    messageText: z.string().nullish(), snippet: z.string().nullish(),
    preview: z.union([z.string(), z.object({ body: z.string().nullish(), subject: z.string().nullish() })]).nullish(),
  })).default([]),
});
// Composio returns the tool's data directly or wrapped in `data`.
const unwrap = (value: unknown) => {
  const v = value as { data?: unknown } | null;
  return v && typeof v.data === "object" && v.data !== null ? v.data : value;
};
// Gmail search writes spaces and nesting slashes in label names as hyphens.
export const labelQuery = (label: string) => "label:" + label.trim().replace(/[\s/]+/g, "-");

// Map the digest's reads onto the actions declared in relay.json. Locally, `runtimeTools()` uses the test account in
// .env.local. In a hosted run, Relay chooses the workspace's Gmail account and answers the unsent check.
export function actionTools(relay: RelayTools = runtimeTools()): DigestTools {
  return {
    async mailbox() {
      return z.object({ emailAddress: z.email() }).parse(unwrap(await relay.call("GMAIL_GET_PROFILE", {}))).emailAddress;
    },
    // ponytail: reads the 50 newest labelled emails. Follow nextPageToken if a backlog outgrows that.
    async labelled(label) {
      const { messages } = page.parse(unwrap(await relay.call("GMAIL_FETCH_EMAILS", {
        query: labelQuery(label), max_results: 50, verbose: true, include_payload: false,
      })));
      return messages.map(m => {
        const preview = typeof m.preview === "string" ? m.preview : m.preview?.body;
        return {
          messageId: m.messageId ?? m.id ?? "",
          sender: (m.sender ?? "(unknown sender)").slice(0, 500),
          subject: (m.subject ?? (typeof m.preview === "object" ? m.preview?.subject : undefined) ?? "(no subject)").slice(0, 1000),
          preview: (m.messageText || m.snippet || preview || "").slice(0, 2000),
        };
      });
    },
    unsent: (mailbox, ids) => unsentMessages(mailbox, ids),
  };
}
