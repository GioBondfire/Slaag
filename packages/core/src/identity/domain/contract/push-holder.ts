/** What a phone's push registration hangs on: a parent's sign-in or a child's linked device. */
export type PushHolder = { kind: "signIn" | "linkedDevice"; id: string };
