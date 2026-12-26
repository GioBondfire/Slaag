import { createServerFn } from "@tanstack/react-start";
import { getIdentity } from "../composition.js";

/** What the sign-in page offers. Public: it runs before anyone is signed in. */
export const signInOptionsFn = createServerFn({ method: "GET" }).handler(async () => ({ google: (await getIdentity()).hasGoogle }));
