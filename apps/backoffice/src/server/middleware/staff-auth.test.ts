import { describe, expect, it } from "vitest";
import { resolveStaffActor } from "./staff-auth.js";

const headers = (h: Record<string, string>) => (name: string) => h[name];

describe("staff auth (first-pass development sign-in)", () => {
  it("refuses every call unless development sign-in is switched on", () => {
    expect(() => resolveStaffActor(headers({ "x-dev-staff-user": "u1" }), {})).toThrow("error.auth.not_configured");
  });
  it("puts the staff actor with its known roles on the context", () => {
    const actor = resolveStaffActor(headers({ "x-dev-staff-user": "u1", "x-dev-staff-roles": "content_curator, owner" }), { STAFF_AUTH_DEV: "1" });
    expect(actor).toEqual({ kind: "staff", userId: "u1", roles: ["content_curator"] });
  });
  it("refuses a request without a user", () => {
    expect(() => resolveStaffActor(headers({}), { STAFF_AUTH_DEV: "1" })).toThrow("error.auth.not_signed_in");
  });
});
