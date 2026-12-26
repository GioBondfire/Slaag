import { Alert, Button, Text } from "@slaag/ui";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { errorText } from "../i18n";
import { m } from "../paraglide/messages.js";

/** Refusal keys (401 and 403) get "no access"; anything else a generic message. */
const NOT_SIGNED_IN = "error.auth.not_signed_in";
const REFUSALS = [NOT_SIGNED_IN, "error.not_authorised", "error.auth.no_back_office_access"];

/**
 * Shown in place of a page whose loader failed. The HTTP status was already set by the server
 * function (401, 403…), so a refused page is not answered with 500.
 */
export function ErrorNotice({ error }: ErrorComponentProps) {
  const key = error instanceof Error ? error.message : "error.unexpected";
  const refused = REFUSALS.includes(key);
  return (
    <Alert kind={refused ? "warning" : "danger"} title={refused ? m.bo_error_refused_title() : m.bo_error_failed_title()}>
      {refused ? m.bo_error_refused_body() : m.bo_error_failed_body()}
      <Text tone="subtle" size="small">
        {errorText(key)}
      </Text>
      {key === NOT_SIGNED_IN && (
        <Button register="parent" variant="secondary" href="/sign-in">
          {m.bo_sign_in_submit()}
        </Button>
      )}
    </Alert>
  );
}
