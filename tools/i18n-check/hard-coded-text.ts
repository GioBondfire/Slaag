import ts from "typescript";

/**
 * AC-X1's static check: user-facing text in UI source must come from message functions, not literals.
 * Flags, in .tsx source:
 * - text between JSX tags (`<Title>Pyplyn</Title>`);
 * - a string literal in a JSX child expression (`{"Pyplyn"}`, `{`Pyplyn ${n}`}`);
 * - a string literal given to a user-facing JSX attribute (`title="…"`, `label={"…"}`);
 * - a string literal under a user-facing property in an object literal (`{ title: "…" }`, as in route
 *   `head` metadata or Mantine `data` items).
 * Only text with a letter counts, so punctuation, numbers and symbols pass. A line containing
 * `i18n-ignore` (or the line after one) is skipped: for text that is not language, such as a code.
 */
export const USER_FACING_NAMES = new Set(["title", "label", "placeholder", "alt", "aria-label", "description", "error", "tooltip", "message", "confirmLabel", "cancelLabel", "header", "empty", "closeLabel", "navLabel"]);

export interface HardCodedText {
  file: string;
  line: number;
  text: string;
}

const hasLetter = (s: string) => /\p{L}/u.test(s);

function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join("…");
  return null;
}

function nameOf(name: ts.PropertyName | ts.JsxAttributeName): string {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : name.getText();
}

export function findHardCodedText(source: string, file = "source.tsx"): HardCodedText[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines = source.split("\n");
  const found: HardCodedText[] = [];
  const report = (node: ts.Node, text: string) => {
    // JSX text starts with the whitespace before it: report the line of its first visible character.
    const lead = ts.isJsxText(node) ? node.text.length - node.text.trimStart().length : 0;
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf) + lead).line;
    if (lines[line]?.includes("i18n-ignore") || lines[line - 1]?.includes("i18n-ignore")) return;
    if (hasLetter(text)) found.push({ file, line: line + 1, text: text.trim() });
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) report(node, node.text);
    else if (ts.isJsxExpression(node) && node.expression) {
      const text = literalText(node.expression);
      const parent = node.parent;
      const isChild = ts.isJsxElement(parent) || ts.isJsxFragment(parent);
      const isUserFacingAttribute = ts.isJsxAttribute(parent) && USER_FACING_NAMES.has(nameOf(parent.name));
      if (text !== null && (isChild || isUserFacingAttribute)) report(node, text);
    } else if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer) && USER_FACING_NAMES.has(nameOf(node.name))) {
      report(node, node.initializer.text);
    } else if (ts.isPropertyAssignment(node) && USER_FACING_NAMES.has(nameOf(node.name))) {
      const text = literalText(node.initializer);
      if (text !== null) report(node, text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}
