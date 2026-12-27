import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { findHardCodedText } from "./hard-coded-text";

const ROOT = join(import.meta.dirname, "../..");

function uiSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "paraglide" || e.name === "node_modules" ? [] : uiSources(path);
    return e.name.endsWith(".tsx") ? [path] : [];
  });
}

describe("AC-X1: no hard-coded user-facing text", () => {
  it("finds none in the apps' UI source or the email layout", () => {
    const apps = readdirSync(join(ROOT, "apps"), { withFileTypes: true }).filter((e) => e.isDirectory());
    const found = [...apps.map((app) => join(ROOT, "apps", app.name, "src")), join(ROOT, "packages/notification-templates/src")]
      .flatMap(uiSources)
      .flatMap((file) => findHardCodedText(readFileSync(file, "utf8"), relative(ROOT, file)))
      .map((f) => `${f.file}:${f.line} ${JSON.stringify(f.text)}`);
    expect(found).toEqual([]);
  });

  it("catches text, literal children, user-facing attributes and properties", () => {
    const source = [
      `const head = { meta: [{ title: "Slaag · Back office" }] };`,
      `const tabs = [{ value: "a", label: "Ankers" }];`,
      `export const A = () => (`,
      `  <Alert title="Geen toegang" color="red">`,
      `    Meld aan`,
      `    {"Probeer weer"}`,
      "    {`${n} bladsye`}",
      `    <Button aria-label={"Sluit"} size="xs">{m.close()}</Button>`,
      `    {" · "}`,
      `    <Code>{"ABC-123"}</Code> {/* i18n-ignore */}`,
      `  </Alert>`,
      `);`,
    ].join("\n");
    expect(findHardCodedText(source).map((f) => [f.line, f.text])).toEqual([
      [1, "Slaag · Back office"],
      [2, "Ankers"],
      [4, "Geen toegang"],
      [5, "Meld aan"],
      [6, "Probeer weer"],
      [7, "… bladsye"],
      [8, "Sluit"],
    ]);
  });
});

describe("Message catalogues", () => {
  const catalogue = (locale: string) => JSON.parse(readFileSync(join(ROOT, "packages/i18n/messages", `${locale}.json`), "utf8")) as Record<string, string>;
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();

  it("have the same keys and placeholders in every language", () => {
    const af = catalogue("af");
    const en = catalogue("en");
    expect(Object.keys(en).sort()).toEqual(Object.keys(af).sort());
    for (const key of Object.keys(af)) if (key !== "$schema") expect([key, placeholders(en[key] ?? "")]).toEqual([key, placeholders(af[key] ?? "")]);
  });
});
