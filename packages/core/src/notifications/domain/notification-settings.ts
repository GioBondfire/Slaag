import type { Lane } from "./contract/alert-types.js";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Notifications' decided defaults, in one place (NOTIFICATIONS-CONTEXT.md §4.4). Milliseconds. */
export const NotificationSettings = {
  /** Sends at once, per lane. Starting values, to be tuned with the load test (N30). */
  laneLimits: { urgent: 10, standard: 10, push: 25, bulk: 5 } satisfies Record<Lane, number>,
  /** A claim is a lease: longer than one attempt can take. */
  lease: 60 * SECOND,
  /** A worker with less of its lease left than this doesn't start a send (N23). */
  minimumTimeToSend: 20 * SECOND,
  sendTimeout: 15 * SECOND,

  emailRetryDelays: [30 * SECOND, MINUTE, 2 * MINUTE, 5 * MINUTE, 10 * MINUTE, 20 * MINUTE, 40 * MINUTE, HOUR],
  emailRetryWindow: 24 * HOUR,
  pushRetryDelays: [20 * SECOND, 2 * MINUTE],
  pushRetryWindow: 10 * MINUTE,
  pushAttempts: 3,
  /** Another context can't answer: growing pauses, until the notice is stale. */
  readRetryDelays: [5 * SECOND, 15 * SECOND, 30 * SECOND, MINUTE, 2 * MINUTE, 5 * MINUTE],

  /** How long an unknown outcome waits for the email provider's report (N6). */
  feedbackWait: 2 * MINUTE,
  billingFeedbackWait: 15 * MINUTE,

  /** Prep session reminders are spread over this long. */
  reminderSpread: 90 * SECOND,
  /** The last deletion email waits this long for the first (N26). */
  deletionEmailWait: DAY,
  deletionEmailRecheck: MINUTE,

  digestPageSize: 200,
  planBatch: 50,
  planAtOnce: 5,

  retention: {
    records: 90 * DAY,
    billingRecords: 365 * DAY,
    staffActions: 365 * DAY,
    feedbackReports: 30 * DAY,
    deletedAccountMarkers: 90 * DAY,
    unusedRegistrations: 90 * DAY,
    blockedAddresses: 365 * DAY,
    /** Longer than any request can take. */
    departures: DAY,
  },
  /** Staff alerts have no brand to take a language from. */
  staffLanguage: "af",
} as const;

export const time = { SECOND, MINUTE, HOUR, DAY } as const;
