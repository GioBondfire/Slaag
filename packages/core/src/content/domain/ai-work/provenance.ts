import type { MicroUsd } from "../../../shared/kernel/money.js";

/** An AI route: provider, model, prompt version. Provider and model are opaque strings to the domain. */
export interface AiRoute {
  provider: string;
  model: string;
  promptVersion: string;
}

export const routeKey = (r: AiRoute): string => `${r.provider}/${r.model}/${r.promptVersion}`;

/** Every AI output records where it came from, so pages can be re-extracted and cost is known. */
export interface Provenance {
  taskKind: string;
  route: AiRoute;
  /** Champion (applied) or shadow (stored for comparison only). */
  routeRole: "champion" | "shadow";
  costMicroUsd: MicroUsd;
  at: Date;
  attempt: number;
}
