/** Never log it: it holds the address and the link in plain text. */
export type TakenInvitation = { send: true; recipient: string; link: string; brandId: string; language: string } | { send: false };

/** What Notifications asks Account (§9.2). If Account can't answer it throws, and nothing is sent. */
export interface AccountReads {
  /** User IDs of the account's parents in this brand. */
  parentsOf(accountId: string, brandId: string): Promise<string[]>;
  /** Whether this User is a parent in any account of this brand. */
  isParentInBrand(userId: string, brandId: string): Promise<boolean>;
  ownerOf(accountId: string, brandId: string): Promise<string | null>;
  isChildOf(childId: string, accountId: string, brandId: string): Promise<boolean>;
  firstNameOf(childId: string): Promise<string | null>;
  /** The language saved on the account's brand membership (AC-X4). */
  languageOf(accountId: string, brandId: string): Promise<string>;
  /** Like Identity's `takeDelivery`: the invited address and link, or `send: false` once it is over. */
  takeInvitation(invitationId: string): Promise<TakenInvitation>;
  /** Every (account, brand) membership in a fixed order, a page at a time, for the digest. */
  memberships(after: { accountId: string; brandId: string } | null, limit: number): Promise<{ accountId: string; brandId: string }[]>;
}
