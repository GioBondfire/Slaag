import type { ReactNode } from "react";
import classes from "./PageHeader.module.css";

/** A page's title and a short line on what it is for (parent register and back office). */
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={classes.root}>
      <div className={classes.text}>
        <h1 className={classes.title}>{title}</h1>
        {description && <p className={classes.description}>{description}</p>}
      </div>
      {actions && <div className={classes.actions}>{actions}</div>}
    </div>
  );
}
