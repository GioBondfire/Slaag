import { FixedClock } from "../shared/adapters/fakes/fakes.js";
import { InMemoryUsageLimits } from "./in-memory-usage-limits.js";
import { usageLimitsContract } from "./usage-limits.contract.js";

usageLimitsContract("in memory", () => {
  const clock = new FixedClock();
  return { clock, limits: new InMemoryUsageLimits(clock) };
});
