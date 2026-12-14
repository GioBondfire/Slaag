import type { ReactNode } from "react";
import { CheckIcon, CloseIcon, ErrorIcon, InfoIcon, WarningIcon } from "../icons";
import classes from "./Alert.module.css";

/** danger is for real problems only (payment, errors), never for a child's wrong answer. */
export type AlertKind = "info" | "success" | "warning" | "danger";

export type AlertProps = {
  kind: AlertKind;
  title: string;
  children?: ReactNode;
  /** When given, shows a close button with this accessible name, e.g. "Maak toe". */
  closeLabel?: string;
  onClose?: () => void;
};

const ICONS = { info: <InfoIcon size={22} />, success: <CheckIcon size={22} />, warning: <WarningIcon size={22} />, danger: <ErrorIcon size={22} /> };

/** An inline message (parent register). Kitchen sink › 08 Alerts, banners & toasts. */
export function Alert({ kind, title, children, closeLabel, onClose }: AlertProps) {
  return (
    <div className={classes.root} data-kind={kind} role={kind === "danger" ? "alert" : "status"}>
      <span className={classes.icon}>{ICONS[kind]}</span>
      <div className={classes.body}>
        <strong className={classes.title}>{title}</strong>
        {children}
      </div>
      {closeLabel && onClose && (
        <button type="button" className={classes.close} aria-label={closeLabel} onClick={onClose}><CloseIcon size={18} /></button>
      )}
    </div>
  );
}
