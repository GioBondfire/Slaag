import { createFileRoute } from "@tanstack/react-router";
import { getDeps } from "../../../../../server/composition.js";
import { handleMobileNotifications } from "../../../../../server/notifications/mobile.js";

/** Android's Notifications operations (packages/contracts/src/notifications/mobile-api.ts). */
export const Route = createFileRoute("/api/mobile/v1/notifications/$")({
  server: { handlers: { POST: async ({ request }) => handleMobileNotifications(await getDeps(), request) } },
});
