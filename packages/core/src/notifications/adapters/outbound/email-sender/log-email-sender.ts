import type { EmailSender } from "../../../application/ports/email-sender.js";

/** Development only: says that an email would go out, never its address, text or link. */
export const logEmailSender = (log: (line: string) => void): EmailSender => ({
  async send(email, { alertType, deliveryId }) {
    log(`email not sent (NOTIFICATIONS_EMAIL_MODE=log): ${alertType} to ${email.recipientRef}, delivery ${deliveryId}`);
    return { kind: "accepted" };
  },
  health: () => "up",
});
