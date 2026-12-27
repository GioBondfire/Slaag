import type { RenderedEmail } from "../ports/message-renderer.js";

/**
 * An email ready to go: the only object that holds an address together with its text and links. It
 * lives in memory while sending, and refuses to become a string, JSON or a log line.
 */
export class ReadyEmail {
  readonly #recipient: string;
  readonly #message: RenderedEmail;
  constructor(
    /** Null: the staff sender. */
    readonly brandId: string | null,
    /** Safe to log: who it is for, by ID. */
    readonly recipientRef: string,
    recipient: string,
    message: RenderedEmail,
    /** For the mail program's one-click unsubscribe (N32). */
    readonly unsubscribeAddress: string | null = null,
  ) {
    this.#recipient = recipient;
    this.#message = message;
  }
  /** For the email sender alone. */
  reveal(): RenderedEmail & { recipient: string } {
    return { ...this.#message, recipient: this.#recipient };
  }
  toJSON(): never {
    throw new Error("a ready email must not be serialised");
  }
  toString(): string {
    return "[ReadyEmail]";
  }
  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return "[ReadyEmail]";
  }
}
