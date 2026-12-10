import { ConcurrencyConflict, InvariantViolation, NotAuthorised, NotFound } from "@slaag/core/shared";
import { describe, expect, it } from "vitest";
import { ClientError, NOT_SIGNED_IN, toClientError } from "./errors.js";

describe("toClientError", () => {
  it("maps refusals and domain errors to a status and key, never 500", () => {
    expect(toClientError(new ClientError(NOT_SIGNED_IN, 401))).toEqual({ code: 401, key: NOT_SIGNED_IN });
    expect(toClientError(new NotAuthorised("error.not_authorised"))).toEqual({ code: 403, key: "error.not_authorised" });
    expect(toClientError(new NotFound("Question", "q1")).code).toBe(404);
    expect(toClientError(new ConcurrencyConflict("Fact", "f1", 1, 2)).code).toBe(409);
    expect(toClientError(new InvariantViolation("error.x")).code).toBe(422);
  });
  it("leaves unexpected errors as 500 without leaking their message", () => {
    expect(toClientError(new Error("db password wrong"))).toEqual({ code: 500, key: "error.unexpected" });
  });
});
