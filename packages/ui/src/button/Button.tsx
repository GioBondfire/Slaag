import { UnstyledButton } from "@mantine/core";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { SpinnerIcon } from "../icons";
import classes from "./Button.module.css";

export type ChildButtonVariant = "primary" | "signature" | "secondary" | "spark" | "ghost";
export type ParentButtonVariant = "primary" | "secondary" | "tonal" | "tertiary" | "danger" | "signature";

type Common = {
  /** lg: the one main action on a screen; md: everything else. */
  size?: "md" | "lg";
  leftSection?: ReactNode;
  rightSection?: ReactNode;
  /** Shows a spinner, keeps the label, and blocks clicks. */
  loading?: boolean;
  /** Renders a link styled as a button. */
  href?: string;
} & Omit<ComponentPropsWithoutRef<"button">, "color">;

type WithLabel = { children: ReactNode; iconOnly?: false };
/** An icon-only button must say what it does. */
type IconOnly = { children: ReactNode; iconOnly: true; "aria-label": string };

/**
 * The product's button. `register` picks the child look (pill, tactile edge, 56–64 px) or the parent look
 * (flat, 10 px radius, 44–52 px); each register has its own variants. Kitchen sink › 02 Buttons.
 */
export type ButtonProps = Common &
  (WithLabel | IconOnly) &
  ({ register: "child"; variant?: ChildButtonVariant } | { register: "parent"; variant?: ParentButtonVariant });

export function Button({ register, variant = "primary", size = "md", leftSection, rightSection, loading = false,
  iconOnly = false, href, disabled, children, className, ...rest }: ButtonProps) {
  const data = {
    "data-register": register,
    "data-variant": variant,
    "data-size": size,
    "data-icon-only": iconOnly || undefined,
    "data-loading": loading || undefined,
  };
  const content = (
    <>
      {loading ? <SpinnerIcon size={18} className={classes.spinner} /> : leftSection}
      {children}
      {!loading && rightSection}
    </>
  );
  const cls = className ? `${classes.root} ${className}` : classes.root;
  if (href !== undefined && !disabled) {
    return (
      <UnstyledButton component="a" href={href} className={cls} {...data} {...(rest as ComponentPropsWithoutRef<"a">)}>
        {content}
      </UnstyledButton>
    );
  }
  return (
    <UnstyledButton type="button" className={cls} disabled={disabled} aria-busy={loading || undefined}
      {...data} {...rest} onClick={loading ? undefined : rest.onClick}>
      {content}
    </UnstyledButton>
  );
}
