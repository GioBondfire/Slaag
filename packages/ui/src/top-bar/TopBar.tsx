import type { ComponentPropsWithoutRef, ElementType, ReactNode } from "react";
import classes from "./TopBar.module.css";

/**
 * The app header (parent app and back office): logo, then the section links, then optional account
 * controls at the end. Kitchen sink › 09 Navigation › parent top bar.
 */
export function TopBar({ logo, navLabel, children, end }: { logo: ReactNode; navLabel: string; children: ReactNode; end?: ReactNode }) {
  return (
    <header className={classes.root}>
      <div className={classes.start}>
        {logo}
        <nav aria-label={navLabel} className={classes.nav}>{children}</nav>
      </div>
      {end}
    </header>
  );
}

type TopBarLinkProps<C extends ElementType> = { component?: C; children: ReactNode } & Omit<ComponentPropsWithoutRef<C>, "component" | "children">;

/**
 * One section link. Pass your router's link as `component` (e.g. TanStack Router's Link): the current page is
 * highlighted from `aria-current="page"`, which router links set themselves.
 */
export function TopBarLink<C extends ElementType = "a">({ component, children, ...rest }: TopBarLinkProps<C>) {
  const Component: ElementType = component ?? "a";
  return <Component className={classes.link} {...rest}>{children}</Component>;
}

/** The page frame under the top bar: the page's content, centred, with the register's spacing. */
export function AppFrame({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <div className={classes.frame}>
      {header}
      <main className={classes.main}>{children}</main>
    </div>
  );
}
