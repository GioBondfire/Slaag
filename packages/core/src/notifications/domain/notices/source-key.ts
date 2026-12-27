import type { AlertType } from "../contract/alert-types.js";

/** What makes a notice the same one again, however often its cause is reported (§4.1). */
export const sourceKey = {
  event: (eventId: string, type: AlertType) => `event:${eventId}:${type}`,
  /** One per failure episode and kind, whatever the event's own ID (N25). */
  billing: (noticeId: string, type: AlertType) => `billing:${noticeId}:${type}`,
  digest: (week: string, accountId: string, brandId: string) => `digest:${week}:${brandId}:${accountId}`,
};
