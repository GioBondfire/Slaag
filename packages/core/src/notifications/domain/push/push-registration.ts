/** Which phone reaches which User, through one live sign-in or linked device (N13, N14). */
export interface PushRegistration {
  id: string;
  userId: string;
  brandId: string;
  /** The app's own ID for this installation; siblings and a parent on one phone share it. Not a secret, and not proof. */
  installationId: string;
  /** The push provider's address of the installation. */
  token: string;
  viaKind: "signIn" | "linkedDevice";
  viaId: string;
  /** Whether the phone lets the app show notifications. */
  allowed: boolean;
  refreshedAt: Date;
}
