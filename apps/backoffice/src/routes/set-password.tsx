import { Alert, Button, PageHeader, Stack, TextField } from "@slaag/ui";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { postAuth } from "../auth-client";
import { errorText } from "../i18n";
import { m } from "../paraglide/messages.js";

/** Where an invitation or reset link lands. The token is after the #, so the server never sees it in a URL. */
export const Route = createFileRoute("/set-password")({ component: SetPasswordPage });

function SetPasswordPage() {
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const [done, setDone] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    const answer = await postAuth("/reset-password", { token, newPassword });
    setBusy(false);
    setRefusal(answer.status === "refused" ? answer.key : undefined);
    if (answer.status === "refused") return;
    window.history.replaceState(null, "", window.location.pathname); // the used token leaves the address bar
    setDone(true);
  }

  if (done) {
    return (
      <Stack gap="md">
        <Alert kind="success" title={m.bo_set_password_done_title()}>
          {m.bo_set_password_done_body()}
        </Alert>
        <Button register="parent" href="/sign-in">
          {m.bo_sign_in_submit()}
        </Button>
      </Stack>
    );
  }
  return (
    <Stack gap="md">
      <PageHeader title={m.bo_set_password_title()} />
      {refusal && (
        <Alert kind="warning" title={m.bo_set_password_refused_title()}>
          {errorText(refusal)}
        </Alert>
      )}
      <form onSubmit={save}>
        <Stack gap="md">
          <TextField
            register="parent"
            type="password"
            name="new-password"
            autoComplete="new-password"
            required
            label={m.bo_set_password_new()}
            description={m.bo_set_password_hint()}
            value={newPassword}
            onChange={(e) => setNewPassword(e.currentTarget.value)}
          />
          <Button register="parent" type="submit" size="lg" loading={busy}>
            {m.bo_set_password_submit()}
          </Button>
        </Stack>
      </form>
    </Stack>
  );
}
