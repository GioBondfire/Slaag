import logoDark from "@slaag/brands/assets/slaag/logo-dark.svg";
import logoLight from "@slaag/brands/assets/slaag/logo-light.svg";
import classes from "./Logo.module.css";

/** The brand logo. dark: on light grounds (default). light: on dark or coloured grounds. Minimum width 96 px. */
export function Logo({ tone = "dark", label = "Slaag" }: { tone?: "dark" | "light"; label?: string }) {
  return <img src={tone === "dark" ? logoDark : logoLight} alt={label} className={classes.logo} />;
}
