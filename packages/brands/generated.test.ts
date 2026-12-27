// Fails when a generated token file no longer matches its brand file: run `pnpm brands:build` and commit.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs build scripts, no type declarations
import { render as renderCss } from "./build-css.mjs";
// @ts-expect-error -- plain .mjs build scripts, no type declarations
import { render as renderMantine } from "./build-mantine.mjs";
// @ts-expect-error -- plain .mjs build scripts, no type declarations
import { render as renderEmail } from "./build-email.mjs";
// @ts-expect-error -- plain .mjs build scripts, no type declarations
import { outputPath, render as renderCompose } from "./build-compose.mjs";
// @ts-expect-error -- plain .mjs build scripts, no type declarations
import { brandIds, brandsDir } from "./tokens.mjs";

const read = (path: string) => readFileSync(path, "utf8");

describe.each(brandIds() as string[])("generated tokens for %s are up to date", (id) => {
  it("CSS variables", () => expect(read(join(brandsDir, "dist", `${id}.css`))).toBe(renderCss(id)));
  it("Mantine theme", () => expect(read(join(brandsDir, "dist", `${id}.mantine.ts`))).toBe(renderMantine(id)));
  it("Email tokens", () => expect(read(join(brandsDir, "dist", `${id}.email.ts`))).toBe(renderEmail(id)));
  it("Compose tokens", () => expect(read(outputPath(id))).toBe(renderCompose(id)));
});
