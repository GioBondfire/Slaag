import { z } from "zod";
import type { Sites } from "../application/deps.js";

/** Where mail comes from and links go to: one per brand, and one for staff. */
export interface Sender {
  /** `Slaag <boodskappe@…>` */
  from: string;
  replyTo: string | null;
  origin: string;
}
export interface NotificationsSenders extends Sites {
  /** Null: staff. */
  of(brandId: string | null): Sender;
}

const Sender = z.object({ from: z.string().includes("@"), replyTo: z.string().includes("@").nullable().default(null), origin: z.url().transform((u) => new URL(u).origin) });
const Senders = z.object({ brands: z.record(z.string(), Sender), staff: Sender });

export function notificationsSenders(input: { brands: ReadonlyMap<string, Sender>; staff: Sender }): NotificationsSenders {
  const of = (brandId: string | null): Sender => {
    const sender = brandId === null ? input.staff : input.brands.get(brandId);
    if (!sender) throw new Error(`no sender for brand ${brandId}`);
    return sender;
  };
  return { of, originOf: (brandId) => of(brandId).origin };
}

/**
 * From `NOTIFICATIONS_SENDERS` (JSON) until brand records exist:
 * `{"brands":{"slaag":{"from":"Slaag <…>","replyTo":"…","origin":"https://…"}},"staff":{"from":"…","origin":"https://…"}}`.
 */
export function readNotificationsSenders(env: NodeJS.ProcessEnv): NotificationsSenders {
  let raw: unknown;
  try {
    raw = JSON.parse(env.NOTIFICATIONS_SENDERS ?? "");
  } catch {
    throw new Error("NOTIFICATIONS_SENDERS is missing or not JSON");
  }
  const parsed = Senders.safeParse(raw);
  if (!parsed.success) throw new Error(`NOTIFICATIONS_SENDERS: check ${parsed.error.issues.map((i) => i.path.join(".") || "the top level").join(", ")}`);
  return notificationsSenders({ brands: new Map(Object.entries(parsed.data.brands)), staff: parsed.data.staff });
}
