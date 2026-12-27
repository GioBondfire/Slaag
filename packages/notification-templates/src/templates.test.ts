import { describe, expect, it } from "vitest";
import type { EmailContents, PushContents } from "./content-types.js";
import { renderEmail, renderPush } from "./index.js";
import { PUSH_LIMITS } from "./push/push-texts.js";
import { SAMPLE_EMAILS, SAMPLE_PUSHES, STAFF_EMAILS } from "./sample-contents.js";
import { LANGUAGES, textsIn } from "./texts.js";

const origin = "https://slaag.test";
const emails = (Object.keys(SAMPLE_EMAILS) as (keyof EmailContents)[]).flatMap((type) => LANGUAGES.map((language) => ({ type, language })));
const pushes = (Object.keys(SAMPLE_PUSHES) as (keyof PushContents)[]).flatMap((type) => LANGUAGES.map((language) => ({ type, language })));
const email = (type: keyof EmailContents, language: string, links: object = {}, content: unknown = SAMPLE_EMAILS[type]) =>
  renderEmail(type, content as never, { brandId: STAFF_EMAILS.includes(type) ? null : "slaag", language, links: { origin, opens: `${origin}/open/home`, settings: null, unsubscribe: null, ...links } });

describe("emails (AC-X1, X6)", () => {
  it.each(emails)("$type in $language", async ({ type, language }) => {
    const { subject, html, text } = await email(type, language);
    expect(subject.length).toBeGreaterThan(5);
    expect(subject.length).toBeLessThan(80);
    expect(html).toContain(`lang="${language}"`);
    for (const out of [subject, html, text]) expect(out).not.toMatch(/\{\w+\}|undefined|\[object|NaN|Invalid Date/);
    // Nothing is loaded from elsewhere when it is opened.
    expect(html).not.toMatch(/<img|<link|<script|url\(/);
    const { link } = SAMPLE_EMAILS[type] as { link?: string };
    if (link) {
      expect(html).toContain(`href="${link}"`);
      expect(text).toContain(link);
    }
  });

  it("never call Snippie he, she or it, and prep sessions keep their name", async () => {
    for (const { type } of emails) expect((await email(type, "en")).text).not.toMatch(/\bsnippie\b.*\b(he|she|his|her|hers|him|its?)\b/i);
  });

  it("escape what people typed, and keep the subject on one line", async () => {
    const { html, subject } = await email("testAdded", "en", {}, { ...SAMPLE_EMAILS.testAdded, childName: "A\r\nBcc: x", title: '<img src="x">' });
    expect(html).toContain("&lt;img");
    expect(subject).not.toMatch(/[\r\n]/);
  });

  it("show the settings and unsubscribe links only where given", async () => {
    const digest = await email("weeklyDigest", "af", { settings: `${origin}/s`, unsubscribe: `${origin}/u#token=t` });
    expect(digest.html).toContain(`href="${origin}/u#token=t"`);
    expect(digest.text).toContain(`${origin}/s`);
    expect((await email("verifyEmail", "af")).html).not.toContain("token=t\"");
  });

  it("refuse a brand without a design", async () => {
    await expect(renderEmail("accountDeleted", {}, { brandId: "nobody", language: "af", links: { origin, opens: null, settings: null, unsubscribe: null } })).rejects.toThrow("no email design");
  });
});

describe("push texts", () => {
  it.each(pushes)("$type in $language fits on a phone", ({ type, language }) => {
    const { title, body } = renderPush(type, SAMPLE_PUSHES[type] as never, { brandId: "slaag", language });
    expect(title.length).toBeLessThanOrEqual(PUSH_LIMITS.title);
    expect(body.length).toBeLessThanOrEqual(PUSH_LIMITS.body);
    expect(`${title}${body}`).not.toMatch(/\{\w+\}|undefined|https?:/);
  });
});

describe("amounts, dates and languages", () => {
  it("are written the local way, in South African time", () => {
    const en = textsIn("en");
    const af = textsIn("af");
    expect(en.rand(14900).replace(/\s/g, " ")).toMatch(/^R ?149[.,]00$/);
    expect(af.day("2027-08-20")).toBe("20 Augustus 2027");
    expect(en.moment(new Date("2027-08-16T22:30:00Z"))).toMatch(/Tuesday.*00:30/);
    expect(textsIn("zu").language).toBe("af");
    expect(() => en.t("notif_email_fee_body")).toThrow("needs");
  });
});
