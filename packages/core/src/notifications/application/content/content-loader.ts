import type { EmailContents, PushContents } from "@slaag/notification-templates/content-types";
import type { AlertType } from "../../domain/contract/alert-types.js";
import type { Opens } from "../../domain/contract/opens.js";
import type { DropReason } from "../../domain/deliveries/drop-reason.js";
import type { Notice } from "../../domain/notices/notice.js";
import type { Deps } from "../deps.js";

export type EmailContentOf<T extends AlertType> = T extends keyof EmailContents ? EmailContents[T] : null;
export type PushContentOf<T extends AlertType> = T extends keyof PushContents ? PushContents[T] : null;

/** What a loader found out, just before sending. */
export type Loaded<T extends AlertType = AlertType> =
  | {
      send: true;
      email: EmailContentOf<T>;
      push: PushContentOf<T>;
      opens: Opens | null;
      /** Only where another context holds the address. In memory only: never log or store it. */
      held?: { recipient: string; brandId: string | null; language: string };
    }
  /** The context that owns the facts no longer stands by them. */
  | { send: false; reason?: DropReason }
  /** Not its turn yet. */
  | { send: "later"; at: Date };

export type LoadContent<T extends AlertType> = (deps: Deps, notice: Notice) => Promise<Loaded<T>>;
export type ContentLoaders = { [T in AlertType]: LoadContent<T> };

export const NOT_TRUE = { send: false } as const;
