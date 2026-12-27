import type { Notice } from "../../domain/notices/notice.js";
import type { Deps } from "../deps.js";

/** Null once the child is gone. Read for each send, never stored (N5). */
export const childNameOf = (deps: Deps, notice: Notice): Promise<string | null> => deps.account.firstNameOf(notice.need("childId"));
