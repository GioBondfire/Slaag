import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCAL_DATA_ACTION, RedeemLinkCodeResponse, refused, RenewHandOverResponse } from "./identity/index.js";
import { openApiText } from "./openapi.js";

describe("the mobile contract", () => {
  it("openapi.json is up to date (else run: pnpm --filter @slaag/contracts openapi)", () => {
    expect(readFileSync(new URL("../openapi.json", import.meta.url), "utf8")).toBe(openApiText());
  });

  it("each outcome has one fixed local-data action (I57)", () => {
    expect(LOCAL_DATA_ACTION).toEqual({ unavailable: "preserve", suspended: "clearQuestionsAfterSync", notLinked: "clearChildData", codeNotValid: "preserve", tryAgain: "preserve" });
    expect(RedeemLinkCodeResponse.safeParse(refused("codeNotValid")).success).toBe(true);
    expect(RedeemLinkCodeResponse.safeParse({ outcome: "codeNotValid", localDataAction: "clearChildData" }).success).toBe(false);
    expect(RenewHandOverResponse.safeParse(refused("notLinked")).success).toBe(true);
  });
});
