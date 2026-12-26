import { describe, expect, it } from "vitest";
import type { FixedClock } from "../shared/adapters/fakes/fakes.js";
import type { LimitSubject, UsageLimits } from "./usage-limits.js";

const MINUTE = 60_000;
const KEY = "linkCode.failedRedemption";

/** What every UsageLimits adapter must do (I66). */
export function usageLimitsContract(name: string, make: () => { limits: UsageLimits; clock: FixedClock }): void {
  describe(`UsageLimits contract: ${name}`, () => {
    let n = 0;
    const subjects = (): LimitSubject[] => [
      { type: "ip", id: `ip-${++n}-${Math.random()}` },
      { type: "installation", id: `inst-${n}-${Math.random()}` },
    ];
    const attempt = () => `attempt-${++n}-${Math.random()}`;

    it("lets ten of eleven simultaneous attempts through", async () => {
      const { limits } = make();
      const who = subjects();
      const results = await Promise.all(Array.from({ length: 11 }, () => limits.reserve(who, KEY, attempt())));
      expect(results.filter((r) => r.allowed)).toHaveLength(10);
    });

    it("blocks for a full hour, past the window's end", async () => {
      const { limits, clock } = make();
      const who = subjects();
      for (let i = 0; i < 10; i++) await limits.reserve(who, KEY, attempt());
      clock.advance(59 * MINUTE);
      expect((await limits.reserve(who, KEY, attempt())).allowed).toBe(false);
      clock.advance(1 * MINUTE);
      expect((await limits.reserve(who, KEY, attempt())).allowed).toBe(true);
    });

    it("a blocked subject blocks the pair, and the other subject is not charged", async () => {
      const { limits } = make();
      const [ip, inst] = subjects() as [LimitSubject, LimitSubject];
      for (let i = 0; i < 10; i++) await limits.reserve([ip], KEY, attempt());
      for (let i = 0; i < 3; i++) expect((await limits.reserve([ip, inst], KEY, attempt())).allowed).toBe(false);
      const alone = await Promise.all(Array.from({ length: 11 }, () => limits.reserve([inst], KEY, attempt())));
      expect(alone.filter((r) => r.allowed)).toHaveLength(10);
    });

    it("hands the tenth slot back after a success, once", async () => {
      const { limits } = make();
      const who = subjects();
      for (let i = 0; i < 9; i++) await limits.reserve(who, KEY, attempt());
      const tenth = await limits.reserve(who, KEY, attempt());
      if (!tenth.allowed) throw new Error("tenth refused");
      await limits.refund(tenth.reservation);
      await limits.refund(tenth.reservation);
      expect((await limits.reserve(who, KEY, attempt())).allowed).toBe(true);
      expect((await limits.reserve(who, KEY, attempt())).allowed).toBe(false);
    });

    it("purges counters only when window and block are over", async () => {
      const { limits, clock } = make();
      const who = subjects();
      for (let i = 0; i < 10; i++) await limits.reserve(who, KEY, attempt());
      clock.advance(30 * MINUTE);
      await limits.purgeExpired();
      expect((await limits.reserve(who, KEY, attempt())).allowed).toBe(false);
      clock.advance(31 * MINUTE);
      expect(await limits.purgeExpired()).toBeGreaterThanOrEqual(2);
    });
  });
}
