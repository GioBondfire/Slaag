import type { IdGenerator } from "../../shared/kernel/ids.js";
import type { Clock } from "../../shared/ports/clock.js";
import type { RandomSource } from "../../shared/ports/random.js";
import type { DomainEvent } from "../../shared/ports/event-publisher.js";
import type { UnitOfWork, UnitOfWorkContext } from "../../shared/ports/unit-of-work.js";
import { ALERT_CATALOGUE, type SourceContext } from "../domain/catalogue/alert-catalogue.js";
import type { AlertType } from "../domain/contract/alert-types.js";
import type {
  AccountReads,
  AddressHasher,
  BillingReads,
  EmailFeedbackTranslator,
  EmailSender,
  IdentityReads,
  MessageRenderer,
  NotificationsLog,
  NotificationsRepositories,
  NotificationSwitches,
  PrepReads,
  PushSender,
  SendingMetrics,
  SteadyClock,
  UnsubscribeTokens,
} from "./ports/index.js";

/** Where links in messages point. Null: the back office. */
export interface Sites {
  originOf(brandId: string | null): string;
}

/** Every port, handed in by the composition root. */
export interface NotificationsAdapters {
  uow: UnitOfWork<{ notifications: NotificationsRepositories }>;
  clock: Clock;
  steadyClock: SteadyClock;
  ids: IdGenerator;
  random: RandomSource;
  identity: IdentityReads;
  account: AccountReads;
  prep: PrepReads;
  billing: BillingReads;
  /** The contexts that exist: only alert types that need no other are switched on. */
  available: ReadonlySet<SourceContext>;
  emailSender: EmailSender;
  pushSender: PushSender;
  feedback: EmailFeedbackTranslator;
  renderer: MessageRenderer;
  addressHasher: AddressHasher;
  unsubscribeTokens: UnsubscribeTokens;
  sites: Sites;
  switches: NotificationSwitches;
  metrics: SendingMetrics;
  log: NotificationsLog;
}

export type Deps = NotificationsAdapters;
export type Ctx = UnitOfWorkContext<{ notifications: NotificationsRepositories }>;

export const isAvailable = (deps: Pick<Deps, "available">, type: AlertType): boolean => ALERT_CATALOGUE[type].reads.every((c) => deps.available.has(c));

/** Saves a delivery and publishes what it raised, in the same transaction. */
export async function saveDelivery(ctx: Ctx, delivery: { pullEvents(): DomainEvent[] } & Parameters<NotificationsRepositories["deliveries"]["save"]>[0]): Promise<void> {
  await ctx.repos.notifications.deliveries.save(delivery);
  await ctx.events.publish(delivery.pullEvents());
}
