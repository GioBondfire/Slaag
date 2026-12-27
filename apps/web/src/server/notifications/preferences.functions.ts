import { SetMuteRequest } from "@slaag/contracts/notifications";
import { createServerFn } from "@tanstack/react-start";
import { respond } from "../respond.js";
import { runNotificationsOnWeb } from "./web.js";

// Both are a POST: only a POST always carries the Origin that web.ts checks (I53).

export const notificationPreferencesFn = createServerFn({ method: "POST" }).handler(() => respond((deps, request) => runNotificationsOnWeb(deps, request, "preferences", {})));
export const setMuteFn = createServerFn({ method: "POST" })
  .validator(SetMuteRequest)
  .handler(({ data }) => respond((deps, request) => runNotificationsOnWeb(deps, request, "set-mute", data)));
