import { ProgressBar } from "../progress-bar/ProgressBar";
import { ReadinessPill, type ReadinessStatus } from "../readiness-pill/ReadinessPill";
import classes from "./ChildSummaryCard.module.css";

export type ChildSummaryCardProps = {
  name: string;
  /** e.g. "Graad 5 · Laerskool Oranjerivier". */
  detail: string;
  status: ReadinessStatus;
  statusLabel: string;
  /** Readiness for the next test, 0–100; leave out when no test is planned. */
  percent?: number;
  /** e.g. "gereed vir Wiskunde, Vrydag". */
  percentCaption?: string;
  /** Accessible name of the meter, e.g. "Anja se gereedheid". */
  meterLabel?: string;
  href: string;
  linkLabel: string;
};

/** "Are we on track?" at a glance, one card per child (parent register). Kitchen sink › 07 Cards. */
export function ChildSummaryCard({ name, detail, status, statusLabel, percent, percentCaption, meterLabel, href, linkLabel }: ChildSummaryCardProps) {
  return (
    <article className={classes.root} aria-label={name}>
      <div className={classes.head}>
        <span className={classes.avatar} aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
        <div className={classes.who}>
          <h3 className={classes.name}>{name}</h3>
          <span className={classes.detail}>{detail}</span>
        </div>
        <ReadinessPill status={status} compact>{statusLabel}</ReadinessPill>
      </div>
      {percent !== undefined && (
        <>
          <div className={classes.figure}>
            <span className={classes.percent}>{Math.round(percent)}%</span>
            {percentCaption && <span className={classes.caption}>{percentCaption}</span>}
          </div>
          <ProgressBar register="parent" tone={status} value={percent} label={meterLabel ?? `${name}: ${statusLabel}`} />
        </>
      )}
      <a className={classes.link} href={href}>{linkLabel}</a>
    </article>
  );
}
