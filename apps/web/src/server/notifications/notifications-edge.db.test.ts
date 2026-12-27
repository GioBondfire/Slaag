import { randomBytes } from "node:crypto";
import { MOBILE_NOTIFICATIONS_BASE, MutableAlertType, PreferencesResponse } from "@slaag/contracts/notifications";
import { FakeAccounts } from "@slaag/core/identity/testing";
import type { UserId } from "@slaag/core/shared";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ORIGIN, testEnv } from "../../test-support/env.js";
import { compose, type WebDeps } from "../composition.js";
import { toRefusal } from "../errors.js";
import { handleSignIn } from "../identity/sign-in-mount.js";
import { handleEmailFeedback, handleUnsubscribe } from "./email-links.js";
import { handleMobileNotifications } from "./mobile.js";
import { runNotificationsOnWeb } from "./web.js";

const PASSWORD = "vier groen kameelperde";

/** Notifications' routes on the web app's real composition and PostgreSQL. Account and Billing are stand-ins. */
describe.skipIf(!process.env.DATABASE_URL)("Notifications at the edge", () => {
  let deps: WebDeps;
  const parents = new Set<string>();
  const accounts = new FakeAccounts();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  beforeAll(async () => {
    deps = await compose(testEnv({ NOTIFICATIONS_HASH_KEY: randomBytes(32).toString("base64") }), {
      billing: { accessOf: (id) => accounts.accessOf(id) },
      accounts: {
        membershipOf: async (userId) => (parents.has(userId) ? { accountId: "acc_1", children: [] as UserId[], owner: true } : null),
        accountOfChild: (childId, brandId) => accounts.accountOfChild(childId, brandId),
        parentSince: (userId, accountId) => accounts.parentSince(userId, accountId),
      },
    });
  });
  beforeEach(async () => {
    const tables = await pool.query("select string_agg(format('%I.%I', schemaname, tablename), ', ') as t from pg_tables where schemaname in ('identity', 'notifications')");
    await pool.query(`truncate ${tables.rows[0].t}, system.outbox, system.usage_limits, system.usage_limit_refunds cascade`);
  });
  afterAll(() => pool.end());

  const headers = (over: Record<string, string> = {}) => ({ host: new URL(ORIGIN).host, "content-type": "application/json", "x-forwarded-for": "203.0.113.5", ...over });
  async function signIn(app: "web" | "android") {
    const post = (p: string, body: unknown, from = app) =>
      handleSignIn(deps, new Request(`${ORIGIN}${from === "web" ? "/api/auth" : "/api/mobile/v1/auth"}${p}`, { method: "POST", headers: headers(from === "web" ? { origin: ORIGIN } : {}), body: JSON.stringify(body) }), from);
    const email = `ouer-${crypto.randomUUID()}@example.test`;
    await post("/sign-up/email", { name: "Ouer", email, password: PASSWORD });
    const asked = await pool.query("select payload from system.outbox where type = 'EmailVerificationRequested' order by id desc limit 1");
    const mail = await deps.identity.forNotifications.takeDelivery(asked.rows[0].payload.deliveryId);
    if (!mail.send || !mail.link) throw new Error("no verification email");
    await post("/verify-email", { token: decodeURIComponent(new URL(mail.link).hash.replace("#token=", "")) }, "web");
    const r = await post("/sign-in/email", { email, password: PASSWORD });
    for (const { id } of (await pool.query("select id from identity.users")).rows) parents.add(id);
    const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    return { token: ((await r.json()) as { token?: string }).token, cookie };
  }
  const mobile = async (name: string, body: unknown, token?: string) => {
    const r = await handleMobileNotifications(deps, new Request(`${ORIGIN}${MOBILE_NOTIFICATIONS_BASE}/${name}`, { method: "POST", headers: headers(token ? { authorization: `Bearer ${token}` } : {}), body: JSON.stringify(body) }));
    return { http: r.status, body: await r.json() };
  };

  it("a parent registers a phone and mutes an alert from Android; the contract lists the same alerts as the catalogue", async () => {
    const { token } = await signIn("android");
    expect(await mobile("register-push", { installationId: "installation-1", token: "fcm", allowed: true }, token)).toEqual({ http: 200, body: { outcome: "registered" } });
    expect((await mobile("set-mute", { alertType: "sessionMissed", channel: "email", muted: true }, token)).body).toEqual({ outcome: "saved" });
    const { body } = await mobile("preferences", {}, token);
    const preferences = PreferencesResponse.parse(body);
    expect(preferences.alerts.map((a) => a.alertType).sort()).toEqual([...MutableAlertType.options].sort());
    expect(preferences).toMatchObject({ hasPhone: true, emailBlocked: false });
    expect(preferences.alerts.find((a) => a.alertType === "sessionMissed")?.channels).toContainEqual({ channel: "email", muted: true });
    expect((await mobile("unregister-push", { installationId: "installation-1" }, token)).body).toEqual({ outcome: "removed" });
    expect((await mobile("preferences", {}, token)).body).toMatchObject({ hasPhone: false });
  });

  it("refuses strangers, unknown operations and essential alerts", async () => {
    expect((await mobile("preferences", {})).http).toBe(401);
    const { token } = await signIn("android");
    expect((await mobile("nothing", {}, token)).http).toBe(404);
    expect((await mobile("set-mute", { alertType: "paymentOverdue", channel: "email", muted: true }, token)).http).toBe(400);
    expect((await mobile("set-mute", { alertType: "sessionDue", channel: "email", muted: true }, token)).http).toBe(422);
  });

  it("the browser's preferences need the cookie and the site's own origin (I53)", async () => {
    const { cookie } = await signIn("web");
    const request = (over: Record<string, string>) => new Request(`${ORIGIN}/_serverFn/x`, { method: "POST", headers: headers({ cookie, ...over }) });
    const { body } = await runNotificationsOnWeb(deps, request({ origin: ORIGIN }), "set-mute", { alertType: "weeklyDigest", channel: "email", muted: true });
    expect(body).toEqual({ outcome: "saved" });
    const refused = await runNotificationsOnWeb(deps, request({ origin: "https://evil.test" }), "preferences", {}).catch(toRefusal);
    expect(refused).toMatchObject({ status: 403 });
    await expect(runNotificationsOnWeb(deps, request({ origin: ORIGIN, cookie: "" }), "preferences", {})).rejects.toMatchObject({ status: 401 });
  });

  it("the email links: only a genuine token or report does anything, and neither is logged", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const post = (url: string, body = "") => new Request(`${ORIGIN}${url}`, { method: "POST", headers: { host: new URL(ORIGIN).host }, body });
    expect((await handleUnsubscribe(deps, post("/api/email/unsubscribe?token=forged.token"))).status).toBe(400);
    expect((await handleUnsubscribe(deps, post("/api/email/unsubscribe", "token=forged.token"))).status).toBe(400);
    expect((await handleUnsubscribe(deps, post("/api/email/unsubscribe", "List-Unsubscribe=One-Click"))).status).toBe(400);
    expect((await handleEmailFeedback(deps, post("/api/email-feedback", "{}"))).status).toBe(403);
    expect((await handleEmailFeedback(deps, post("/api/email-feedback", "x".repeat(300_001)))).status).toBe(413);
    const broken = { notifications: { forEmailLinks: { receiveFeedback: () => Promise.reject(new Error("owner@example.test")), muteFromEmail: () => Promise.reject(new Error("tok")) } } } as unknown as WebDeps;
    expect((await handleEmailFeedback(broken, post("/api/email-feedback", "{}"))).status).toBe(500);
    expect((await handleUnsubscribe(broken, post("/api/email/unsubscribe?token=tok"))).status).toBe(500);
    expect(logged.mock.calls.flat().join(" ")).not.toMatch(/owner@|tok\b/);
    logged.mockRestore();
  });
});
