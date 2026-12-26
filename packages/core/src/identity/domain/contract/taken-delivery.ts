export const EMAIL_KINDS = ["verifyEmail", "existingSignIn", "googleSignIn", "resetPassword", "staffInvitation", "staffInvitationExisting", "accountDeleted"] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

/** Never log this: it holds the address and the link in plain text. */
export type TakenDelivery = { send: true; kind: EmailKind; recipient: string; link: string | null; brandId: string | null; language: string } | { send: false };
