import { createFileRoute } from "@tanstack/react-router";
import { getDeps } from "../../../server/composition.js";
import { handleUnsubscribe } from "../../../server/notifications/email-links.js";

/** The digest's one-click unsubscribe. */
export const Route = createFileRoute("/api/email/unsubscribe")({
  server: { handlers: { POST: async ({ request }) => handleUnsubscribe(await getDeps(), request), GET: async () => new Response(null, { status: 405, headers: { allow: "POST" } }) } },
});
