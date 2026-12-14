import type { ReactNode } from "react";
import classes from "./Text.module.css";

export type TextTone = "default" | "muted" | "subtle" | "accent";

/**
 * Running text in the parent register. tone accent (orange) is for doubts and cautions, never errors.
 * mono is for ids and codes.
 */
export function Text({ children, tone = "default", size = "body", mono = false, as: As = "p" }:
  { children: ReactNode; tone?: TextTone; size?: "body" | "small"; mono?: boolean; as?: "p" | "span" | "div" }) {
  return <As className={classes.text} data-tone={tone} data-size={size} data-mono={mono || undefined}>{children}</As>;
}
