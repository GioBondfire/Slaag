import { z } from "zod";

/**
 * What a device does with ONE child's local data after an answer (I57, I64). Never a sibling's.
 * - `preserve`: keep cached questions and unsent answers.
 * - `clearQuestionsAfterSync`: send the answers the server still accepts, then delete the questions.
 * - `clearChildData`: delete questions and unsent answers.
 */
export const LocalDataAction = z.enum(["preserve", "clearQuestionsAfterSync", "clearChildData"]);
export type LocalDataAction = z.infer<typeof LocalDataAction>;

/** The only answers a child's device gets when it isn't let in, each with its one local-data action. */
export const LOCAL_DATA_ACTION = {
  /** Slaag can't answer right now. */
  unavailable: "preserve",
  suspended: "clearQuestionsAfterSync",
  /** Unlinked, child mode ended, child removed: the server doesn't say which. */
  notLinked: "clearChildData",
  /** Wrong, used, expired, replaced or cancelled: never says which. */
  codeNotValid: "preserve",
  /** Too many attempts, or a challenge that no longer counts: ask again later. */
  tryAgain: "preserve",
} as const satisfies Record<string, LocalDataAction>;

export type RefusedOutcome = Exclude<keyof typeof LOCAL_DATA_ACTION, "suspended">;

export const refused = <O extends RefusedOutcome>(outcome: O) => ({ outcome, localDataAction: LOCAL_DATA_ACTION[outcome] });

const refusal = <O extends RefusedOutcome>(outcome: O) => z.object({ outcome: z.literal(outcome), localDataAction: z.literal(LOCAL_DATA_ACTION[outcome]) });
export const Unavailable = refusal("unavailable");
export const NotLinked = refusal("notLinked");
export const CodeNotValid = refusal("codeNotValid");
export const TryAgain = refusal("tryAgain");
