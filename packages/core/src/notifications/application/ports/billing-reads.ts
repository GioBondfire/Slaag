/** What Notifications asks Billing (§9.2). */
export interface BillingReads {
  hasSubscriptionAccess(accountId: string, brandId: string, product: "prep"): Promise<boolean>;
  /** Whether a billing notice still says something true (N25). */
  isNoticeStillTrue(noticeId: string): Promise<boolean>;
}
