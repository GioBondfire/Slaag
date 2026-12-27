import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import { ALERT_CATALOGUE } from "../../../domain/catalogue/alert-catalogue.js";
import { ALERT_TYPES } from "../../../domain/contract/alert-types.js";
import { NotificationSettings } from "../../../domain/notification-settings.js";
import type { Cutoffs } from "../../ports/repositories.js";
import type { Deps } from "../../deps.js";
import { finishAddress, TYPES_THAT_FINISH } from "../sending/finish-address.js";

/** Billing emails are kept longer: proof of what a parent was told. */
const BILLING_TYPES = ALERT_TYPES.filter((t) => ALERT_CATALOGUE[t].audience.kind === "owner");

/** Daily: applies the retention settings, and repeats a `finishDelivery` that a crash left out. */
export const purgeOldRecords =
  (deps: Deps) =>
  async ({ actor }: { actor: Actor }): Promise<Record<string, number>> => {
    requireSystem(actor);
    const unfinished = await deps.uow.run(({ repos }) => repos.notifications.deliveries.withUnfinishedAddress(TYPES_THAT_FINISH, 500));
    for (const id of unfinished) await finishAddress(deps, id);
    const now = deps.clock.now().getTime();
    const cutoffs = Object.fromEntries(Object.entries(NotificationSettings.retention).map(([k, ms]) => [k, new Date(now - ms)])) as unknown as Cutoffs;
    const counts = await deps.uow.run(({ repos }) => repos.notifications.records.purge(cutoffs, BILLING_TYPES));
    return { ...counts, addressesFinished: unfinished.length };
  };
