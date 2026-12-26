import { Button } from "@slaag/ui";
import { postAuth } from "../auth-client";
import { m } from "../paraglide/messages.js";

/** A full page load follows, so nothing a signed-in page showed stays in memory. */
export function SignOutButton() {
  return (
    <Button register="parent" variant="tertiary" onClick={() => postAuth("/sign-out").then(() => window.location.assign("/sign-in"))}>
      {m.bo_sign_out()}
    </Button>
  );
}
