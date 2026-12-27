import { z } from "zod";

const Id = z.string().min(1).max(200);
const Cursor = z.object({ createdAt: z.coerce.date(), id: Id }).nullable().default(null);
const Reason = z.string().min(5).max(500);

export const DeliveryHistoryInput = z.object({ accountId: Id, before: Cursor });
export const FailedEssentialsInput = z.object({ before: Cursor });
/** `confirmedMayRepeat`: staff were warned that the parent may get the email twice. */
export const SendAgainInput = z.object({ deliveryId: Id, reason: Reason, confirmedMayRepeat: z.boolean().default(false) });
export const UnblockAddressInput = z.object({ userId: Id, reason: Reason });
