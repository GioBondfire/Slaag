import { CheckIcon } from "../icons";
import classes from "./Toast.module.css";

export type ToastProps = {
  message: string;
  /** e.g. "Ontdoen". */
  actionLabel?: string;
  onAction?: () => void;
  /** Shows the lime tick; on by default (toasts confirm something that happened). */
  showIcon?: boolean;
};

/**
 * A short confirmation on a navy surface. Place it bottom-centre and dismiss after the brand's duration
 * (components.toast.durationMs, 5 s). Kitchen sink › 08 Alerts, banners & toasts.
 */
export function Toast({ message, actionLabel, onAction, showIcon = true }: ToastProps) {
  return (
    <div className={classes.root} role="status">
      {showIcon && <span className={classes.icon}><CheckIcon size={20} /></span>}
      <span>{message}</span>
      {actionLabel && onAction && <button type="button" className={classes.action} onClick={onAction}>{actionLabel}</button>}
    </div>
  );
}

export const TOAST_DURATION_MS = 5000;
