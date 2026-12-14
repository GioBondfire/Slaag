import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import type { StaffAlert, StaffAlerts } from "../ports/staff-alerts.js";

/** Alerts written to the log only (no email configured). */
export const logStaffAlerts = (log: (m: string) => void = (m) => console.warn(m)): StaffAlerts => ({
  async send(alert) {
    log(`[staff alert] ${alert.subject}\n${alert.text}`);
  },
});

/** The part of the SES client used here, so tests can stand in for it. */
export interface SesSender {
  send(command: SendEmailCommand): Promise<unknown>;
}

/**
 * Staff alerts by email through Amazon SES (TECH-STACK.md › Transactional email). Each alert is
 * one email to every recipient, and also logged; a send that fails is logged, not thrown.
 */
export class SesStaffAlerts implements StaffAlerts {
  constructor(
    private readonly options: { from: string; to: readonly string[]; ses: SesSender; log?: (m: string) => void },
  ) {}

  async send(alert: StaffAlert): Promise<void> {
    const log = this.options.log ?? ((m: string) => console.warn(m));
    log(`[staff alert] ${alert.subject}`);
    try {
      await this.options.ses.send(
        new SendEmailCommand({
          FromEmailAddress: this.options.from,
          Destination: { ToAddresses: [...this.options.to] },
          Content: { Simple: { Subject: { Data: alert.subject, Charset: "UTF-8" }, Body: { Text: { Data: alert.text, Charset: "UTF-8" } } } },
        }),
      );
    } catch (e) {
      log(`[staff alert] email not sent (${e instanceof Error ? e.message : String(e)}): ${alert.subject}`);
    }
  }
}

/**
 * Staff alerts from the environment: STAFF_ALERT_EMAILS (comma-separated recipients) and
 * STAFF_ALERT_FROM (a sender SES has verified) turn on email through SES in SES_REGION (default
 * eu-west-1; credentials from the AWS default chain, e.g. AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY).
 * Without them, alerts are only logged.
 */
export function staffAlertsFromEnv(env: NodeJS.ProcessEnv, log?: (m: string) => void): StaffAlerts {
  const to = (env.STAFF_ALERT_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const from = env.STAFF_ALERT_FROM;
  if (to.length === 0 || !from) {
    if (to.length > 0 || from) throw new Error("Set both STAFF_ALERT_EMAILS and STAFF_ALERT_FROM, or neither");
    return logStaffAlerts(log);
  }
  return new SesStaffAlerts({ from, to, ses: new SESv2Client({ region: env.SES_REGION ?? "eu-west-1" }), log });
}
