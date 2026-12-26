import type { SignInScope } from "../../../domain/sign-in/sign-in-scope.js";

/**
 * Emailed links open a page of ours; the page acts only when the person presses the button. The token
 * is in the fragment, so no server log, referrer or mail scanner's request ever carries it (I53).
 */
export const LINK_PAGES = { verifyEmail: "/verify-email", resetPassword: "/reset-password", setPassword: "/set-password" } as const;

export const linkTo = (origin: string, page: keyof typeof LINK_PAGES, token: string): string => `${origin}${LINK_PAGES[page]}#token=${encodeURIComponent(token)}`;

export const BASE_PATH: Record<SignInScope["app"], string> = { web: "/api/auth", android: "/api/mobile/v1/auth", backOffice: "/api/auth" };
