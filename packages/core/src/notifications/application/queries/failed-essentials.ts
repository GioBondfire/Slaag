import { type Actor, requireAdministrator } from "../../../shared/kernel/actor.js";
import { ALERT_CATALOGUE } from "../../domain/catalogue/alert-catalogue.js";
import { ALERT_TYPES } from "../../domain/contract/alert-types.js";
import type { DeliveryState } from "../../domain/deliveries/delivery.js";
import type { EssentialProblem, FailedEssential, HistoryCursor, HistoryPage } from "../../public/for-back-office.js";
import type { Deps } from "../deps.js";
import type { HistoryEntry } from "../ports/repositories.js";
import { nextCursor, noticeRecord, PAGE_SIZE } from "./notice-record.js";

const ESSENTIAL = ALERT_TYPES.filter((t) => ALERT_CATALOGUE[t].class === "essential");

/** Essential messages somebody has to look at. One that was no longer true isn't a problem (N34). */
export const failedEssentials =
  (deps: Deps) =>
  async (input: { actor: Actor; before?: HistoryCursor | null }): Promise<HistoryPage<FailedEssential>> => {
    requireAdministrator(input.actor);
    const page = await deps.uow.run(({ repos }) => repos.notifications.records.withProblems(ESSENTIAL, { before: input.before ?? null, limit: PAGE_SIZE }));
    const items = page.map((entry) => ({ ...noticeRecord(entry), problems: problemsOf(entry, deps.clock.now()) })).filter((r) => r.problems.length > 0);
    return { items, next: nextCursor(page) };
  };

export function problemsOf({ notice, deliveries, omissions }: HistoryEntry, now: Date): EssentialProblem[] {
  const problems = new Set<EssentialProblem>();
  if (notice.dropReason === "stale") problems.add("tooLate");
  if (omissions.some((o) => o.reason === "nobody")) problems.add("nobodyToTell");
  for (const d of deliveries) {
    const problem = problemOf(d);
    if (problem) problems.add(problem);
  }
  // A payment problem the parent heard of too late, or hasn't yet (N24). Not once it was solved.
  const { deadline } = notice;
  const stillMatters = deliveries.length === 0 || deliveries.some((d) => d.dropReason !== "noLongerTrue");
  const toldAt = deliveries.flatMap((d) => (d.acceptedAt && !d.notDeliveredAt ? [d.acceptedAt] : []));
  if (deadline && deadline <= now && stillMatters && !toldAt.some((at) => at <= deadline)) problems.add("deadlineMissed");
  return [...problems];
}

function problemOf(d: DeliveryState): EssentialProblem | null {
  if (d.notDeliveredAt) return "bounced";
  if (d.state === "failed") return d.maybeSent ? "unconfirmed" : "failed";
  if (d.state !== "dropped") return null;
  if (d.dropReason === "stale") return "tooLate";
  if (d.dropReason === "blockedAddress" || d.dropReason === "noAddress") return d.dropReason;
  if (d.dropReason === "switchedOff") return "failed";
  return null;
}
