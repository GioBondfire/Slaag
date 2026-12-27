import type { EmailFeedbackTranslator, TranslatedFeedback } from "../../../application/ports/email-feedback.js";
import type { MessageRenderer } from "../../../application/ports/message-renderer.js";
import type { NotificationSwitches, NotificationsLog, SendingMetrics, SteadyClock } from "../../../application/ports/operations.js";

export class FakeSteadyClock implements SteadyClock {
  private ms = 0;
  now(): number {
    return this.ms;
  }
  advance(ms: number): void {
    this.ms += ms;
  }
}

export class FakeSwitches implements NotificationSwitches {
  readonly off = new Set<string>();
  async isOff({ lane, alertType }: { lane: string; alertType: string }): Promise<boolean> {
    return this.off.has(lane) || this.off.has(alertType);
  }
}

export class RecordingOperations implements SendingMetrics, NotificationsLog {
  readonly metrics: Record<string, unknown>[] = [];
  readonly problems: { what: string; about: Record<string, unknown> }[] = [];
  accepted(m: Parameters<SendingMetrics["accepted"]>[0]): void {
    this.metrics.push({ metric: "accepted", ...m });
  }
  notSent(m: Parameters<SendingMetrics["notSent"]>[0]): void {
    this.metrics.push({ metric: "notSent", ...m });
  }
  problem(what: string, about: Record<string, string | number | null>): void {
    this.problems.push({ what, about });
  }
}

/** Takes reports as JSON, already in Slaag's words; anything else counts as not genuine. */
export class FakeFeedbackTranslator implements EmailFeedbackTranslator {
  static raw = (reports: (Omit<TranslatedFeedback, "attempt" | "reason" | "address"> & Partial<TranslatedFeedback>)[]): string => JSON.stringify(reports);
  async translate(raw: string): Promise<TranslatedFeedback[] | null> {
    try {
      return (JSON.parse(raw) as TranslatedFeedback[]).map((r) => ({ ...r, attempt: r.attempt ?? null, reason: r.reason ?? null, address: r.address ?? null, occurredAt: new Date(r.occurredAt) }));
    } catch {
      return null;
    }
  }
}

/** The content and links as text, so a test can read what an email was made from. */
export const plainRenderer: MessageRenderer = {
  async email(type, content, { language, links }) {
    const text = JSON.stringify({ type, language, content, links });
    return { subject: type, html: text, text };
  },
  push: (type, content, { language }) => ({ title: `${type} (${language})`, body: JSON.stringify(content) }),
};
