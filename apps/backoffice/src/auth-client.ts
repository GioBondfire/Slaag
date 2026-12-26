/** The sign-in routes' answer (packages/core/src/identity/…/provider-handler.ts). */
export type SignInAnswer = { status: "ok"; url?: string } | { status: "refused"; key: string };

export async function postAuth(path: string, body: Record<string, string> = {}): Promise<SignInAnswer> {
  try {
    const response = await fetch(`/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return (await response.json()) as SignInAnswer;
  } catch {
    return { status: "refused", key: "error.unexpected" };
  }
}
