import { SegmentedControl as MantineSegmentedControl, VisuallyHidden } from "@mantine/core";
import classes from "./SegmentedControl.module.css";

export type SegmentedOption<V extends string> = { value: V; label: string };

export type SegmentedControlProps<V extends string> = {
  /** Visible label above the control ("Wys", "Ry"). */
  label: string;
  value: V;
  onChange: (value: V) => void;
  options: readonly SegmentedOption<V>[];
  /** Keeps the label for screen readers only, where the context makes it obvious (a language switcher in the header). */
  labelHidden?: boolean;
};

/**
 * Switches between views or filters of one list (parent register and back office). Arrow keys move
 * between options. Kitchen sink › 03 Form controls › Parent · choices.
 */
export function SegmentedControl<V extends string>({ label, value, onChange, options, labelHidden = false }: SegmentedControlProps<V>) {
  return (
    <div className={classes.field}>
      {labelHidden ? <VisuallyHidden>{label}</VisuallyHidden> : <span className={classes.label}>{label}</span>}
      <MantineSegmentedControl
        aria-label={label}
        value={value}
        onChange={(v) => onChange(v as V)}
        data={options.map((o) => ({ value: o.value, label: o.label }))}
        classNames={{ root: classes.root, control: classes.control, label: classes.item, indicator: classes.indicator }}
        withItemsBorders={false}
        transitionDuration={150}
      />
    </div>
  );
}
