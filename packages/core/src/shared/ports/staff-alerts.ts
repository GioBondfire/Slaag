/** An operational alert for Slaag staff (e.g. the AI pipeline stopped). Plain text, one subject. */
export interface StaffAlert {
  subject: string;
  text: string;
}

/**
 * Sends alerts to the staff who run Slaag (StaffAlerts port). Best effort: an alert that cannot be
 * sent is logged by the adapter, never thrown, so it never stops the work that raised it.
 */
export interface StaffAlerts {
  send(alert: StaffAlert): Promise<void>;
}
