import { describe, expect, it } from "vitest";
import { testEnv } from "../test-support/env.js";
import { compose } from "./composition.js";
import { brandOf, clientAddress } from "./request-facts.js";

describe("the web app's composition", () => {
  it("starts from its environment alone, without touching the database", async () => {
    const deps = await compose(testEnv());
    expect([...deps.sites.brands.keys()]).toEqual(["slaag", "ander"]);
    expect(deps.signIn({ app: "web", brand: "slaag" })).toBe(deps.signIn({ app: "web", brand: "slaag" }));
  });

  it.each([
    ["IDENTITY_HASH_KEY", "short", "IDENTITY_HASH_KEY must be 32 bytes"],
    ["IDENTITY_SIGNING_KEYS", "[]", "exactly one"],
    ["IDENTITY_SIGNING_KEYS", "{oops", "not JSON"],
    ["IDENTITY_SITES", "", "IDENTITY_SITES is missing"],
    ["NOTIFICATIONS_HASH_KEY", "short", "NOTIFICATIONS_HASH_KEY"],
    ["NOTIFICATIONS_FEEDBACK_TOPICS", "someone-elses-topic", "NOTIFICATIONS_FEEDBACK_TOPICS"],
  ])("refuses to start with a bad %s and never prints its value", async (name, value, message) => {
    const err = await compose(testEnv({ [name]: value })).catch((e: Error) => e);
    expect(String(err)).toContain(message);
    if (value.length > 2) expect(String(err)).not.toContain(value);
  });

  it("knows the brand by its domain only, and the client by our own proxies only", async () => {
    const deps = await compose(testEnv());
    const at = (host: string, forwarded?: string) => new Request("http://internal/", { headers: { host, ...(forwarded ? { "x-forwarded-for": forwarded } : {}) } });
    expect(brandOf(at("ANDER.test"), deps).brandId).toBe("ander");
    expect(() => brandOf(at("slaag.test.evil.test"), deps)).toThrow("error.not_found");
    expect(clientAddress(at("slaag.test", "6.6.6.6, 203.0.113.7"), 1)).toBe("203.0.113.7");
    expect(clientAddress(at("slaag.test", "6.6.6.6, 203.0.113.7, 10.0.0.1"), 2)).toBe("203.0.113.7");
    expect(clientAddress(at("slaag.test"), 1)).toBe("unknown");
  });
});
