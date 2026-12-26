import { z } from "zod";

const Id = z.string().min(1).max(200);
const Permission = z.enum(["content_curator", "moderator", "system_administrator"]);

export const InviteStaffInput = z.object({ email: z.string().min(3).max(320), permissions: z.array(Permission).min(1), language: z.enum(["af", "en"]) });
/** An empty list ends the person's access to the back office. */
export const ChangePermissionsInput = z.object({ userId: Id, permissions: z.array(Permission) });
export const SupportUserLookupInput = z.union([z.strictObject({ email: z.string().min(3).max(320) }), z.strictObject({ userId: Id })]);
