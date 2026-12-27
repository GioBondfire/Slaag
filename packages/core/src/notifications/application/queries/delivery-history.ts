import { type Actor, requireAdministrator } from "../../../shared/kernel/actor.js";
import type { HistoryCursor, HistoryPage, NoticeRecord } from "../../public/for-back-office.js";
import type { Deps } from "../deps.js";
import { nextCursor, noticeRecord, PAGE_SIZE } from "./notice-record.js";

/** "Why didn't I get it?" (N34) */
export const deliveryHistory =
  (deps: Deps) =>
  async (input: { actor: Actor; accountId: string; before?: HistoryCursor | null }): Promise<HistoryPage<NoticeRecord>> => {
    requireAdministrator(input.actor);
    const page = await deps.uow.run(({ repos }) => repos.notifications.records.history(input.accountId, { before: input.before ?? null, limit: PAGE_SIZE }));
    return { items: page.map(noticeRecord), next: nextCursor(page) };
  };
