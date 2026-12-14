import type { ReactNode } from "react";
import { AlmostIcon, CheckIcon, HintIcon } from "../icons";
import classes from "./FeedbackPanel.module.css";

/** correct: lime. partial ("almost"): orange. notYet: neutral grey, never red. */
export type FeedbackKind = "correct" | "partial" | "notYet";

export type FeedbackPanelProps = {
  kind: FeedbackKind;
  title: ReactNode;
  children: ReactNode;
  /** Vonkies earned, shown as "+n" beside the title. */
  reward?: number;
  /** Usually a child Button ("Volgende", "Probeer weer"). */
  action?: ReactNode;
};

const ICONS = { correct: <CheckIcon size={30} />, partial: <AlmostIcon size={28} />, notYet: <HintIcon size={28} /> };

/** The answer-feedback moment (child register). Announced politely to screen readers. Kitchen sink › 04. */
export function FeedbackPanel({ kind, title, children, reward, action }: FeedbackPanelProps) {
  return (
    <div className={classes.root} data-kind={kind} role="status">
      <div className={classes.badge}>{ICONS[kind]}</div>
      <div className={classes.text}>
        <div className={classes.titleRow}>
          <p className={classes.title}>{title}</p>
          {reward !== undefined && reward > 0 && <span className={classes.reward}>+{reward}</span>}
        </div>
        <p className={classes.body}>{children}</p>
      </div>
      {action}
    </div>
  );
}
