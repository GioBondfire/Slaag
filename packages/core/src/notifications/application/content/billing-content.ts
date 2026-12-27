import type { Opens } from "../../domain/contract/opens.js";
import type { BillingNoticeKind } from "../../domain/catalogue/event-triggers.js";
import type { Notice } from "../../domain/notices/notice.js";
import { type EmailContentOf, type LoadContent, type Loaded, NOT_TRUE } from "./content-loader.js";

const account: Opens = { screen: "account", reference: null };

/** Billing's figures travel with the notice; whether it is still true is asked now (N25). */
export const billingContent =
  <T extends BillingNoticeKind>(contentOf: (notice: Notice) => EmailContentOf<T>): LoadContent<T> =>
  async (deps, notice) => {
    if (!(await deps.billing.isNoticeStillTrue(notice.need("billingNoticeId")))) return NOT_TRUE;
    return { send: true, email: contentOf(notice), push: null, opens: account } as Loaded<T>;
  };
