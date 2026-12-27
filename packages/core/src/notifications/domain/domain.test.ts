import { describe, expect, it } from "vitest";
import { ALERT_CATALOGUE } from "./catalogue/alert-catalogue.js";
import { MUTABLE_ALERT_TYPES, planChannels } from "./catalogue/channel-plan.js";
import { EVENT_TRIGGERS } from "./catalogue/event-triggers.js";
import { ALERT_TYPES, type Channel, CHANNELS } from "./contract/alert-types.js";
import { nextAttemptAt, nextReadAt } from "./deliveries/retry-policy.js";
import { FEEDBACK_EFFECT, mayEmail } from "./email-addresses/feedback-rule.js";
import { lastDigestWeek } from "./notices/digest-week.js";

describe("the alert catalogue", () => {
  it("has a cause for every type (AC-X6)", () => {
    const caused = new Set(Object.values(EVENT_TRIGGERS).flatMap((t) => t.alertTypes));
    // The digest comes from the clock.
    expect(ALERT_TYPES.filter((t) => !caused.has(t))).toEqual(["weeklyDigest"]);
  });

  it("lets parents mute only their own learning alerts", () => {
    for (const type of ALERT_TYPES) {
      const { class: cls, mutable, audience } = ALERT_CATALOGUE[type];
      if (cls === "essential" || cls === "staff") expect(mutable, type).toBe(false);
      if (mutable) expect(audience.kind, type).toBe("parents");
    }
    expect(MUTABLE_ALERT_TYPES).toHaveLength(10);
  });

  it("never emails a prep session reminder, and gives a child nothing but that", () => {
    expect(ALERT_CATALOGUE.sessionDue.channels).toEqual(["push"]);
    expect(ALERT_TYPES.filter((t) => ALERT_CATALOGUE[t].audience.kind === "child")).toEqual(["sessionDueChild"]);
    expect(ALERT_CATALOGUE.sessionDueChild.channels).toEqual(["push"]);
  });

  const mutes: Channel[][] = [[], ["email"], ["push"], ["email", "push"]];
  const cases = ALERT_TYPES.flatMap((type) => [[], ["p1"], ["p1", "p2"]].flatMap((phones) => mutes.map((muted) => ({ type, phones, muted }))));
  it.each(cases)("$type with phones $phones and $muted muted: at most one email, no substitute channel", ({ type, phones, muted }) => {
    const definition = ALERT_CATALOGUE[type];
    const { send, leftOut } = planChannels(definition, new Set(muted), phones);
    for (const channel of CHANNELS) {
      const off = definition.mutable && muted.includes(channel);
      const uses = definition.channels.includes(channel);
      expect(send.filter((s) => s.channel === channel)).toHaveLength(!uses || off ? 0 : channel === "email" ? 1 : phones.length);
      const why = !uses ? [] : off ? ["muted"] : channel === "push" && phones.length === 0 ? ["noPhone"] : [];
      expect(leftOut.filter((s) => s.channel === channel).map((l) => l.reason)).toEqual(why);
    }
  });
});

describe("retries", () => {
  const now = new Date("2027-01-10T08:00:00Z");
  const base = { windowStart: now, staleAt: new Date("2027-02-10T08:00:00Z"), now, random: 0.5 };
  it("stop with the window, the attempts or the message's own time", () => {
    expect(nextAttemptAt("email", { ...base, attempts: 1 })).toEqual(new Date(now.getTime() + 30_000));
    expect(nextAttemptAt("email", { ...base, attempts: 1, retryAfterMs: 90_000 })).toEqual(new Date(now.getTime() + 90_000));
    expect(nextAttemptAt("email", { ...base, attempts: 30, windowStart: new Date(now.getTime() - 24 * 3_600_000) })).toBeNull();
    expect(nextAttemptAt("email", { ...base, attempts: 1, staleAt: new Date(now.getTime() + 10_000) })).toBeNull();
    expect(nextAttemptAt("push", { ...base, attempts: 3 })).toBeNull();
  });
  it("of a read grow and never give up by themselves", () => {
    expect(nextReadAt(1, now, 0.5).getTime() - now.getTime()).toBe(5_000);
    expect(nextReadAt(100, now, 0.5).getTime() - now.getTime()).toBe(300_000);
  });
});

describe("the digest week (N28)", () => {
  it.each([
    // Sunday 18:00 in South Africa is 16:00 UTC.
    ["2027-01-10T15:59:59Z", "2027-W53-prev"],
    ["2027-01-10T16:00:00Z", "2027-W01"],
    ["2027-01-11T10:00:00Z", "2027-W01"],
  ])("at %s", (at, name) => {
    const week = lastDigestWeek(new Date(at));
    expect(week.to <= new Date(at)).toBe(true);
    expect(week.to.getTime() - week.from.getTime()).toBe(7 * 24 * 3_600_000);
    expect(week.to.toISOString().slice(11)).toBe("16:00:00.000Z");
    if (name === "2027-W01") {
      expect(week.name).toBe(name);
      expect(week.staleAt.toISOString()).toBe("2027-01-11T10:00:00.000Z");
    } else expect(week.name).toBe("2026-W53");
  });
});

describe("the provider's reports", () => {
  it("a complaint stops ordinary email only; a dead address stops all", () => {
    const at = (reason: "complaint" | "doesNotExist") => ({ addressHash: "h", reason, since: new Date() }) as never;
    expect(mayEmail(at("complaint"), "essential")).toBe(true);
    expect(mayEmail(at("complaint"), "digest")).toBe(false);
    expect(mayEmail(at("doesNotExist"), "essential")).toBe(false);
    expect(FEEDBACK_EFFECT.temporaryBounce.blocks).toBeNull();
  });
});
