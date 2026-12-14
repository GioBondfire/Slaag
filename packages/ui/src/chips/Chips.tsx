import { VonkieIcon } from "../icons";
import classes from "./Chips.module.css";

/** The subject and part of a session, e.g. "Natuurwetenskappe · Deel 1" (child register). */
export function SubjectChip({ children }: { children: string }) {
  return <span className={classes.subject}>{children}</span>;
}

/**
 * neutral: facts (Graad 5). new: lime. soon: magenta (a test tomorrow). ok: teal, running as it should (aktief).
 * attention: orange, waiting on someone (gepouseer). problem: red, real problems only.
 */
export type TagTone = "neutral" | "new" | "soon" | "ok" | "attention" | "problem";

export function Tag({ tone = "neutral", children }: { tone?: TagTone; children: string }) {
  return <span className={classes.tag} data-tone={tone}>{children}</span>;
}

/** The child's vonkies balance. `label` is the accessible text, e.g. "128 vonkies". */
export function CreditsCounter({ count, label }: { count: number; label: string }) {
  return (
    <span className={classes.credits} role="img" aria-label={label}>
      <VonkieIcon />
      <span aria-hidden="true">{count}</span>
    </span>
  );
}
