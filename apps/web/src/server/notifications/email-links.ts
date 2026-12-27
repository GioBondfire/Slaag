import type { WebDeps } from "../composition.js";

/** An SNS message is at most 256 KB; anything longer isn't one. */
const MAX_REPORT = 300_000;

/**
 * The email provider's reports. Not signed by it, or not from our topic: 403. A failure answers 500,
 * so the provider sends the report again. The body is never logged: it names addresses (N21).
 */
export async function handleEmailFeedback(deps: Pick<WebDeps, "notifications">, request: Request): Promise<Response> {
  const raw = await request.text();
  if (raw.length > MAX_REPORT) return new Response(null, { status: 413 });
  try {
    return new Response(null, { status: (await deps.notifications.forEmailLinks.receiveFeedback(raw)) === "stored" ? 200 : 403 });
  } catch (err) {
    console.error("email feedback failed:", err instanceof Error ? err.name : typeof err);
    return new Response(null, { status: 500 });
  }
}

/**
 * Stops the digest (N32): a mail program's one-click POST with the token in the address, or the
 * unsubscribe page's button with the token in the body. Never log the token. There is no GET, so a
 * link scanner changes nothing.
 */
export async function handleUnsubscribe(deps: Pick<WebDeps, "notifications">, request: Request): Promise<Response> {
  try {
    const token = new URL(request.url).searchParams.get("token") ?? new URLSearchParams((await request.text()).slice(0, 4096)).get("token") ?? "";
    return new Response(null, { status: (await deps.notifications.forEmailLinks.muteFromEmail(token)) === "muted" ? 200 : 400, headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  } catch (err) {
    console.error("unsubscribing failed:", err instanceof Error ? err.name : typeof err);
    return new Response(null, { status: 500 });
  }
}
