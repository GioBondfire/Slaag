import { UnstyledButton, VisuallyHidden } from "@mantine/core";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { CheckIcon } from "../icons";
import classes from "./AnswerChoice.module.css";

/** idle: can be picked. correct: the right answer. notYet: the child's wrong pick (never red). dimmed: the others. */
export type AnswerChoiceState = "idle" | "correct" | "notYet" | "dimmed";

export type AnswerChoiceProps = {
  /** A, B, C, D. Replaced by a tick when correct. */
  letter: string;
  state?: AnswerChoiceState;
  children: ReactNode;
  /** Read out after the answer once marked, e.g. "reg" or "nog nie" (from the message catalogue). */
  stateLabel?: string;
} & Omit<ComponentPropsWithoutRef<"button">, "children">;

/** A multiple-choice answer (child register). Kitchen sink › 04 Answer choices & feedback. */
export function AnswerChoice({ letter, state = "idle", children, stateLabel, disabled, className, ...rest }: AnswerChoiceProps) {
  return (
    <UnstyledButton type="button" className={className ? `${classes.root} ${className}` : classes.root} data-state={state}
      disabled={disabled ?? state !== "idle"} aria-pressed={state === "correct" || state === "notYet" ? true : undefined} {...rest}>
      <span className={classes.badge} aria-hidden="true">{state === "correct" ? <CheckIcon size={24} /> : letter}</span>
      <span className={classes.label}>{children}</span>
      {stateLabel && state !== "idle" && <VisuallyHidden>{stateLabel}</VisuallyHidden>}
    </UnstyledButton>
  );
}
