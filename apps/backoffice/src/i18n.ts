import { m } from "./paraglide/messages.js";
import { getLocale } from "./paraglide/runtime.js";

type Message = (inputs?: Record<string, unknown>) => string;
const messages = m as unknown as Record<string, Message | undefined>;

/**
 * The text for an i18n key the server sends (`error.upload.checksum_mismatch` → message
 * `error_upload_checksum_mismatch`). A key without a message yet shows a generic refusal that names
 * the key, so nothing is ever blank.
 */
export function errorText(key: string): string {
  const message = messages[key.replaceAll(".", "_")];
  return message ? message() : m.error_unknown({ key });
}

/** A label for an enum value whose messages share a prefix (`bo_state_` + `in_review`); the raw value if none exists. */
export function enumLabel(prefix: string, value: string): string {
  const message = messages[`${prefix}${value}`];
  return message ? message() : value;
}

/** Date and time in the request's language, in South African time, so the server-rendered and the hydrated text agree. */
export function dateTimeFormat(): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(`${getLocale()}-ZA`, { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" });
}
