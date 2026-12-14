// The brief's UX rules, checked against the brand file so a token change cannot quietly break them.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const brand = JSON.parse(readFileSync(join(import.meta.dirname, "slaag.json"), "utf8"));
const c = brand.components;
const tap = { child: brand.registers.child.tapTarget, parent: brand.registers.parent.tapTarget };
const refs = (o: unknown): string[] => JSON.stringify(o).match(/\{[^}]+\}/g) ?? [];

describe("slaag brand rules", () => {
  it("never shows a wrong answer in red", () => {
    for (const spec of [c.answerChoice.state.notYet, c.feedbackPanel.kind.notYet]) {
      for (const r of refs(spec)) expect(r).not.toMatch(/danger|red/);
    }
  });

  it("keeps child touch targets at least the child tap target", () => {
    expect(c.button.child.height.md).toBeGreaterThanOrEqual(tap.child);
    expect(c.button.child.iconSize).toBeGreaterThanOrEqual(tap.child);
    expect(c.answerChoice.minHeight).toBeGreaterThanOrEqual(tap.child);
    expect(c.input.child.height).toBeGreaterThanOrEqual(tap.child);
    expect(c.bottomBar.itemHeight).toBeGreaterThanOrEqual(tap.child);
  });

  it("keeps parent touch targets at least the parent tap target", () => {
    expect(c.button.parent.height.md).toBeGreaterThanOrEqual(tap.parent);
    expect(c.button.parent.iconSize).toBeGreaterThanOrEqual(tap.parent);
    expect(c.input.parent.height).toBeGreaterThanOrEqual(tap.parent);
    expect(c.tabs.height).toBeGreaterThanOrEqual(tap.parent);
    expect(c.segmentedControl.height).toBeGreaterThanOrEqual(tap.parent);
    expect(c.topBar.link.height).toBeGreaterThanOrEqual(tap.parent);
  });

  it("uses danger colours only for real problems", () => {
    const allowed = ["button.parent.variant.danger", "alert.kind.danger", "input.parent.errorBorder", "input.parent.errorText", "tag.tone.problem"];
    const walk = (o: Record<string, unknown>, path: string[]): void => {
      for (const [k, v] of Object.entries(o)) {
        if (k.startsWith("$")) continue;
        const p = [...path, k];
        if (v && typeof v === "object") walk(v as Record<string, unknown>, p);
        else if (typeof v === "string" && /\{color\.(danger|border\.danger|text\.danger)/.test(v)) {
          expect(allowed.some((a) => p.join(".").startsWith(a)), `${p.join(".")} uses a danger colour`).toBe(true);
        }
      }
    };
    walk(c, []);
  });

  it("records where every component spec came from", () => {
    for (const [name, spec] of Object.entries(c)) {
      if (name.startsWith("$")) continue;
      const s = spec as Record<string, unknown>;
      const origins = "$origin" in s ? [s.$origin] : Object.values(s).map((v) => (v as Record<string, unknown>)?.$origin);
      for (const o of origins) expect(o, name).toMatch(/brand|screens|proposed/);
    }
  });
});
