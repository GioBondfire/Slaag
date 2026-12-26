import { createFileRoute } from "@tanstack/react-router";
import { getIdentity } from "../../../server/composition.js";

const handle = async ({ request }: { request: Request }) => {
  const { signIn, trustedProxyHops } = await getIdentity();
  // Our own proxies append the address they saw; anything before those entries is the client's say-so.
  const seen = (request.headers.get("x-forwarded-for") ?? "").split(",").map((a) => a.trim());
  const ipAddress = (trustedProxyHops > 0 && seen.at(-trustedProxyHops)) || "unknown";
  const language = /PARAGLIDE_LOCALE=en/.test(request.headers.get("cookie") ?? "") ? "en" : "af";
  return signIn(request, { ipAddress, language });
};

/** The back office's sign-in routes. */
export const Route = createFileRoute("/api/auth/$")({ server: { handlers: { GET: handle, POST: handle } } });
