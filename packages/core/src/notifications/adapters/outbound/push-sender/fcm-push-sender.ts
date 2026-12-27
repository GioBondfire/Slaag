import type { SteadyClock } from "../../../application/ports/operations.js";
import type { PushMessage, PushSender } from "../../../application/ports/push-sender.js";
import type { SendOutcome } from "../../../domain/deliveries/send-outcome.js";
import { NotificationSettings } from "../../../domain/notification-settings.js";
import { CircuitBreaker } from "../circuit-breaker.js";
import { networkOutcome } from "../network-failure.js";
import { GoogleAccess, type ServiceAccount } from "./google-access.js";

/** FCM's HTTP v1 interface, one Firebase project per brand. */
export class FcmPushSender implements PushSender {
  private readonly projects: Map<string, { projectId: string; access: GoogleAccess }>;
  private readonly breaker: CircuitBreaker;
  constructor(
    accounts: ReadonlyMap<string, ServiceAccount>,
    clock: SteadyClock,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    this.projects = new Map([...accounts].map(([brandId, account]) => [brandId, { projectId: account.projectId, access: new GoogleAccess(account, fetcher) }]));
    this.breaker = new CircuitBreaker(clock);
  }

  health() {
    return this.breaker.health();
  }

  async send(message: PushMessage): Promise<SendOutcome> {
    const project = this.projects.get(message.brandId);
    if (!project) return { kind: "refused", reason: "noPushProject" };
    const signal = AbortSignal.timeout(NotificationSettings.sendTimeout);
    let token: string;
    try {
      token = await project.access.token(signal);
    } catch {
      return this.breaker.record({ kind: "tryAgain" }); // nothing was sent yet
    }
    try {
      const response = await this.fetcher(`https://fcm.googleapis.com/v1/projects/${project.projectId}/messages:send`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ message: fcmMessage(message, new Date()) }),
        signal,
      });
      if (response.status === 401) project.access.forget();
      return this.breaker.record(await outcomeOf(response));
    } catch (err) {
      return this.breaker.record(networkOutcome(err));
    }
  }
}

/** A visible message, so Android shows it even after the app was stopped; the data part holds IDs only (N29). */
export function fcmMessage(message: PushMessage, now: Date) {
  const { token, title, body, opens, alertType, noticeId, expiresAt } = message;
  const secondsLeft = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
  return {
    token,
    notification: { title, body },
    data: { screen: opens.screen, ...(opens.reference === null ? {} : { reference: opens.reference }) },
    android: {
      priority: "HIGH",
      ttl: `${secondsLeft}s`,
      notification: {
        // A repeat replaces the first on the phone.
        tag: noticeId,
        // One Android channel per alert type, created by the app.
        channel_id: alertType,
        // Hidden on a locked phone.
        visibility: "PRIVATE",
      },
    },
  };
}

async function outcomeOf(response: Response): Promise<SendOutcome> {
  if (response.ok) return { kind: "accepted" };
  const body = (await response.json().catch(() => null)) as { error?: { status?: string; details?: { errorCode?: string }[] } } | null;
  const reason = body?.error?.details?.find((d) => d.errorCode)?.errorCode ?? body?.error?.status ?? `HTTP_${response.status}`;
  // The app was removed, or the address belongs to another Firebase project.
  if (reason === "UNREGISTERED" || reason === "SENDER_ID_MISMATCH") return { kind: "addressGone" };
  const wait = Number(response.headers.get("retry-after"));
  const later: SendOutcome = Number.isFinite(wait) && wait > 0 ? { kind: "tryAgain", retryAfterMs: wait * 1000 } : { kind: "tryAgain" };
  if (response.status === 429 || response.status === 503 || response.status === 401 || response.status === 403 || response.status === 404) return later;
  return response.status >= 500 ? { kind: "unknown" } : { kind: "refused", reason };
}
