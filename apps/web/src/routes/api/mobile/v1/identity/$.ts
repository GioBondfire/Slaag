import { createFileRoute } from "@tanstack/react-router";
import { getDeps } from "../../../../../server/composition.js";
import { handleMobileIdentity } from "../../../../../server/identity/mobile.js";

/** Android's Identity operations (packages/contracts/src/identity/mobile-api.ts). */
export const Route = createFileRoute("/api/mobile/v1/identity/$")({
  server: { handlers: { POST: async ({ request }) => handleMobileIdentity(await getDeps(), request) } },
});
