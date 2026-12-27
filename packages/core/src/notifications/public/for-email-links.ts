/** Two public routes, without a sign-in. */
export interface NotificationsForEmailLinks {
  /** `stored`: answer 200, also for a repeat. `rejected`: not signed by the provider, or not our topic. */
  receiveFeedback(raw: string): Promise<"stored" | "rejected">;
  /** Stops only that User's digest email in that brand. Never log the token (N32). */
  muteFromEmail(token: string): Promise<"muted" | "invalid">;
}
