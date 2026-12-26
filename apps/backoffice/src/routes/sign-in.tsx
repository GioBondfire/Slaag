import { Alert, Button, PageHeader, Stack, TextField } from "@slaag/ui";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { postAuth, type SignInAnswer } from "../auth-client";
import { errorText } from "../i18n";
import { m } from "../paraglide/messages.js";
import { signInOptionsFn } from "../server/identity/sign-in.functions";

export const Route = createFileRoute("/sign-in")({
  validateSearch: (search: Record<string, unknown>): { error?: string } => (typeof search.error === "string" ? { error: search.error } : {}),
  loader: () => signInOptionsFn(),
  component: SignInPage,
});

function SignInPage() {
  const { google } = Route.useLoaderData();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | undefined>(Route.useSearch().error);
  const [linkSent, setLinkSent] = useState(false);

  async function send(path: string, body: Record<string, string>, onOk: (answer: Extract<SignInAnswer, { status: "ok" }>) => void) {
    setBusy(true);
    setRefusal(undefined);
    setLinkSent(false);
    const answer = await postAuth(path, body);
    setBusy(false);
    if (answer.status === "ok") onOk(answer);
    else setRefusal(answer.key);
  }
  const signIn = (e: FormEvent) => {
    e.preventDefault();
    void send("/sign-in/email", { email, password }, () => window.location.assign("/"));
  };
  const withGoogle = () => send("/sign-in/social", { provider: "google", returnTo: "/", errorReturnTo: "/sign-in" }, ({ url }) => url && window.location.assign(url));
  const forgot = () => (email ? send("/request-password-reset", { email }, () => setLinkSent(true)) : setRefusal("bo.sign_in.forgot_need_email"));

  return (
    <Stack gap="md">
      <PageHeader title={m.bo_sign_in_title()} />
      {refusal && (
        <Alert kind="warning" title={m.bo_sign_in_refused_title()}>
          {errorText(refusal)}
        </Alert>
      )}
      {linkSent && (
        <Alert kind="info" title={m.bo_sign_in_forgot_sent_title()}>
          {m.bo_sign_in_forgot_sent_body()}
        </Alert>
      )}
      <form onSubmit={signIn}>
        <Stack gap="md">
          <TextField register="parent" type="email" name="email" autoComplete="username" required label={m.bo_sign_in_email()} value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
          <TextField register="parent" type="password" name="password" autoComplete="current-password" required label={m.bo_sign_in_password()} value={password} onChange={(e) => setPassword(e.currentTarget.value)} />
          <Button register="parent" type="submit" size="lg" loading={busy}>
            {m.bo_sign_in_submit()}
          </Button>
        </Stack>
      </form>
      {google && (
        <Button register="parent" variant="secondary" onClick={withGoogle}>
          {m.bo_sign_in_google()}
        </Button>
      )}
      <Button register="parent" variant="tertiary" onClick={forgot}>
        {m.bo_sign_in_forgot()}
      </Button>
    </Stack>
  );
}
