import { createFileRoute } from "@tanstack/react-router";
import { getDeps } from "../../../../../server/composition.js";
import { handleSignIn } from "../../../../../server/identity/sign-in-mount.js";

/** The brand's Android sign-in routes (bearer token). */
export const Route = createFileRoute("/api/mobile/v1/auth/$")({
  server: { handlers: { POST: async ({ request }) => handleSignIn(await getDeps(), request, "android") } },
});
