import { createServerOnlyFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader, setResponseStatus } from "@tanstack/react-start/server";
import { getDeps, type WebDeps } from "./composition.js";
import { toRefusal } from "./errors.js";

/** Runs one operation for the browser: sets its cookies, and turns any error into a status and a message key. */
export const respond = createServerOnlyFn(async <T>(work: (deps: WebDeps, request: Request) => Promise<{ body: T; cookies: string[] }>): Promise<T> => {
  try {
    const { body, cookies } = await work(await getDeps(), getRequest());
    if (cookies.length > 0) setResponseHeader("set-cookie", cookies);
    return body;
  } catch (err) {
    const refusal = toRefusal(err);
    setResponseStatus(refusal.status);
    if (refusal.cookies.length > 0) setResponseHeader("set-cookie", [...refusal.cookies]);
    // The client gets the message key and nothing else.
    throw new Error(refusal.key);
  }
});
