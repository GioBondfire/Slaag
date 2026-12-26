import { DomainError } from "../../../../shared/kernel/errors.js";
import type { ProviderHooks } from "../../../application/provider-hooks.js";

/**
 * The hooks as the sign-in provider gets them. Those that run after the provider has committed are
 * tried again on a passing failure (they are safe to repeat). If `userCreated` still fails, the first
 * authenticated request creates the User instead (I62), so the sign-up itself must not fail.
 */
export function retryingHooks(hooks: ProviderHooks, options: { attempts?: number; pauseMs?: number; log?: (message: string, err: unknown) => void } = {}): ProviderHooks {
  const { attempts = 3, pauseMs = 100, log = (message, err) => console.error(message, err) } = options;
  const retried =
    <I>(name: string, hook: (input: I) => Promise<void>) =>
    async (input: I): Promise<void> => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await hook(input);
        } catch (err) {
          // A refusal is an answer, not a failure.
          if (err instanceof DomainError || attempt >= attempts) {
            log(`identity: hook ${name} failed after ${attempt} attempt(s)`, err);
            throw err;
          }
          await new Promise((r) => setTimeout(r, pauseMs * 2 ** (attempt - 1)));
        }
      }
    };
  const userCreated = retried("userCreated", hooks.userCreated);
  return {
    ...hooks,
    userCreated: (input) => userCreated(input).catch(() => undefined),
    emailProven: retried("emailProven", hooks.emailProven),
    passwordReset: retried("passwordReset", hooks.passwordReset),
    signedOutEverywhere: retried("signedOutEverywhere", hooks.signedOutEverywhere),
    emailRequested: retried("emailRequested", hooks.emailRequested),
  };
}
