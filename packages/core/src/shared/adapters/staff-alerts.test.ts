import type { SendEmailCommand } from "@aws-sdk/client-sesv2";
import { describe, expect, it } from "vitest";
import { SesStaffAlerts, staffAlertsFromEnv } from "./staff-alerts.js";

describe("staff alerts", () => {
  it("emails every recipient through SES", async () => {
    const sent: SendEmailCommand[] = [];
    const alerts = new SesStaffAlerts({ from: "alerts@slaag.test", to: ["a@slaag.test", "b@slaag.test"], ses: { send: async (c) => void sent.push(c) }, log: () => {} });
    await alerts.send({ subject: "Stopped", text: "Body" });
    expect(sent[0]?.input).toMatchObject({
      FromEmailAddress: "alerts@slaag.test",
      Destination: { ToAddresses: ["a@slaag.test", "b@slaag.test"] },
      Content: { Simple: { Subject: { Data: "Stopped" }, Body: { Text: { Data: "Body" } } } },
    });
  });

  it("logs instead of throwing when SES refuses", async () => {
    const logs: string[] = [];
    const alerts = new SesStaffAlerts({ from: "x@slaag.test", to: ["y@slaag.test"], ses: { send: async () => Promise.reject(new Error("throttled")) }, log: (m) => logs.push(m) });
    await alerts.send({ subject: "Stopped", text: "Body" });
    expect(logs.join("\n")).toContain("email not sent (throttled)");
  });

  it("only logs without configuration, and refuses half a configuration", async () => {
    const logs: string[] = [];
    await staffAlertsFromEnv({}, (m) => logs.push(m)).send({ subject: "S", text: "T" });
    expect(logs[0]).toContain("[staff alert] S");
    expect(() => staffAlertsFromEnv({ STAFF_ALERT_EMAILS: "a@slaag.test" })).toThrow();
  });
});
