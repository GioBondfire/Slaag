import { AsyncLocalStorage } from "node:async_hooks";

/** What Slaag knows about the provider request being handled; the library's callbacks don't carry it. */
export interface Flow {
  /** The library's endpoint, e.g. `/sign-in/email`. */
  path: string;
  language: string;
  /** Google's `auth_time`, once its ID token has been read. */
  googleAuthTime: Date | null;
}

export const flows = new AsyncLocalStorage<Flow>();

export function currentFlow(): Flow {
  const flow = flows.getStore();
  if (!flow) throw new Error("identity: a sign-in flow ran outside its handler");
  return flow;
}
