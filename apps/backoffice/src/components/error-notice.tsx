import { Alert, Text } from "@slaag/ui";
import type { ErrorComponentProps } from "@tanstack/react-router";

/** Refusal keys (401 and 403) get "no access"; anything else a generic message. */
const REFUSALS = ["error.auth.not_signed_in", "error.auth.not_configured", "error.not_authorised", "error.auth.customer_only"];

/**
 * Shown in place of a page whose loader failed. The HTTP status was already set by the server
 * function (401, 403…), so a refused page is not answered with 500. Literal Afrikaans strings, as
 * in the other screens (i18n is not set up yet; CONTENT-IMPLEMENTATION.md).
 */
export function ErrorNotice({ error }: ErrorComponentProps) {
  const key = error instanceof Error ? error.message : "error.unexpected";
  const refused = REFUSALS.includes(key);
  return (
    <Alert kind={refused ? "warning" : "danger"} title={refused ? "Geen toegang" : "Iets het skeefgeloop"}>
      {refused ? "Meld aan met 'n personeelrekening wat hierdie bladsy mag sien." : "Probeer weer, of laat weet die stelseladministrateur."}
      <Text tone="subtle" size="small" mono>
        {key}
      </Text>
    </Alert>
  );
}
