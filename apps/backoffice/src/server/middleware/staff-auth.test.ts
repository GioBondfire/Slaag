import type { StaffPermission, UserId } from "@slaag/core/shared";
import { describe, expect, it } from "vitest";
import { resolveStaffActor, type StaffIdentity } from "./staff-auth.js";

function identity(permissions: StaffPermission[] | null): StaffIdentity {
  return {
    origin: "https://office.test",
    forBackOfficeResolver: {
      authenticate: async () => ({
        principal: permissions === null ? { kind: "anonymous" } : { kind: "user", userId: "u1" as UserId, method: "password", authenticatedAt: new Date(), signIn: { signInId: "s", scope: { app: "backOffice" } } },
        responseCookies: ["renewed=1"],
      }),
      getCurrentPermissions: async () => permissions ?? [],
    },
  };
}
const request = (method = "GET", origin?: string) => new Request("https://office.test/_serverFn/x", { method, headers: origin ? { origin } : {} });

describe("staff auth", () => {
  it("puts the staff actor with its current permissions on the context", async () => {
    expect(await resolveStaffActor(identity(["content_curator"]), request())).toEqual({
      actor: { kind: "staff", userId: "u1", permissions: ["content_curator"] },
      responseCookies: ["renewed=1"],
    });
  });
  it("refuses who isn't signed in, and at once who has no permissions left", async () => {
    await expect(resolveStaffActor(identity(null), request())).rejects.toMatchObject({ message: "error.auth.not_signed_in", status: 401 });
    await expect(resolveStaffActor(identity([]), request())).rejects.toMatchObject({ message: "error.auth.no_back_office_access", status: 403 });
  });
  it("takes changes only from the back office's own pages", async () => {
    await expect(resolveStaffActor(identity(["moderator"]), request("POST"))).rejects.toMatchObject({ status: 403 });
    await expect(resolveStaffActor(identity(["moderator"]), request("POST", "https://evil.test"))).rejects.toMatchObject({ status: 403 });
    await expect(resolveStaffActor(identity(["moderator"]), request("POST", "https://office.test"))).resolves.toBeDefined();
  });
});
