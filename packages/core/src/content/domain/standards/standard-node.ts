import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";

export interface StandardNodeText {
  title: string;
  description: string;
  /** Content items, where the document lists them (stored on the deepest node). */
  contentItems: string[];
}

export interface StandardNodeState {
  id: string;
  standardId: string;
  /** 1-based level within the standard. */
  level: number;
  parentId: string | null;
  order: number;
  /** Text per language, e.g. { af: {...}, en: {...} }. */
  texts: Record<string, StandardNodeText>;
  metadata: { teachingTimeHours?: number; assessmentWeighting?: number };
}

/** A language-independent node of a standard with text per language (O11). */
export class StandardNode extends AggregateRoot<StandardNodeState> {
  static restore(s: StandardNodeState, r: number): StandardNode {
    return new StandardNode(s, r);
  }
  static create(id: string, s: Omit<StandardNodeState, "id" | "texts" | "metadata">, language: string, text: StandardNodeText): StandardNode {
    invariant(text.title.trim().length > 0, "error.standard_node.title_empty");
    return new StandardNode({ id, ...s, texts: { [language]: text }, metadata: {} }, 0);
  }
  get standardId() {
    return this.state.standardId;
  }
  get level() {
    return this.state.level;
  }
  get parentId() {
    return this.state.parentId;
  }
  text(language: string): StandardNodeText | undefined {
    return this.state.texts[language];
  }
  /** A later language's document adds its text to the existing node. */
  setText(language: string, text: StandardNodeText): void {
    invariant(text.title.trim().length > 0, "error.standard_node.title_empty");
    this.state.texts[language] = text;
  }
  setMetadata(m: StandardNodeState["metadata"]): void {
    this.state.metadata = { ...this.state.metadata, ...m };
  }
}
