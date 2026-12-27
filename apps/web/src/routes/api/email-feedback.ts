import { createFileRoute } from "@tanstack/react-router";
import { getDeps } from "../../server/composition.js";
import { handleEmailFeedback } from "../../server/notifications/email-links.js";

/** SES events through SNS. */
export const Route = createFileRoute("/api/email-feedback")({
  server: { handlers: { POST: async ({ request }) => handleEmailFeedback(await getDeps(), request) } },
});
