import { createFileRoute } from "@tanstack/react-router";
import { getDeps } from "../../../server/composition.js";
import { handleSignIn } from "../../../server/identity/sign-in-mount.js";

const handle = async ({ request }: { request: Request }) => handleSignIn(await getDeps(), request, "web");

/** The brand's web sign-in routes (cookies). */
export const Route = createFileRoute("/api/auth/$")({ server: { handlers: { GET: handle, POST: handle } } });
