import { FEEDBACK_EFFECT } from "../../../domain/email-addresses/feedback-rule.js";
import { inSequence } from "../../../../shared/kernel/in-sequence.js";
import type { Deps } from "../../deps.js";

/**
 * The email provider's report: checked on its original bytes, reduced to the fields we need, stored.
 * The original, and the address in it, are never stored or logged (N21). The rest happens in a job.
 */
export const receiveEmailFeedback =
  (deps: Deps) =>
  async (raw: string): Promise<"stored" | "rejected"> => {
    const translated = await deps.feedback.translate(raw);
    if (translated === null) return "rejected";
    await deps.uow.run(({ repos }) =>
      inSequence(translated, ({ address, ...entry }) =>
        repos.notifications.feedback.add({ ...entry, addressHash: address !== null && FEEDBACK_EFFECT[entry.kind].blocks ? deps.addressHasher.hash(address) : null }),
      ),
    );
    return "stored";
  };
