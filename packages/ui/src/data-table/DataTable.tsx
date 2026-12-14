import { Table } from "@mantine/core";
import type { HTMLAttributes, ReactNode } from "react";
import classes from "./DataTable.module.css";

export type DataTableColumn<Row> = {
  /** Stable id for the column. */
  key: string;
  /** Column heading. Leave empty for an actions column; give `label` so screen readers still hear one. */
  header: ReactNode;
  /** Accessible name for a column whose header is empty, e.g. "Aksies". */
  label?: string;
  cell: (row: Row) => ReactNode;
  /** end: numbers (right-aligned, tabular figures). */
  align?: "start" | "end";
  /** Monospace, for ids and codes. */
  mono?: boolean;
  /** Bold first column, e.g. a name. */
  emphasis?: boolean;
};

export type DataTableProps<Row> = {
  columns: DataTableColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** A visible title for the table ("Komende toetse"). */
  caption?: string;
  /** Shown in place of the table when there are no rows. */
  empty: ReactNode;
  /** Extra attributes per row, e.g. data-* hooks for tests. */
  rowProps?: (row: Row) => HTMLAttributes<HTMLTableRowElement> & Record<`data-${string}`, string | undefined>;
};

/**
 * Rows of records with column headings (parent register and back office). Kitchen sink › 11 Tables & data.
 * Scrolls sideways on narrow screens instead of squashing columns.
 */
export function DataTable<Row>({ columns, rows, rowKey, caption, empty, rowProps }: DataTableProps<Row>) {
  if (rows.length === 0) {
    return (
      <div className={classes.root}>
        {caption && <p className={classes.caption}>{caption}</p>}
        <p className={classes.empty}>{empty}</p>
      </div>
    );
  }
  return (
    <div className={classes.root}>
      <Table.ScrollContainer minWidth="40rem" type="native">
        <Table unstyled className={classes.table}>
          {caption && <caption className={classes.caption}>{caption}</caption>}
          <Table.Thead>
            <Table.Tr>
              {columns.map((c) => (
                <Table.Th key={c.key} scope="col" data-align={c.align} aria-label={c.header ? undefined : c.label}>
                  {c.header}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((row) => (
              <Table.Tr key={rowKey(row)} {...rowProps?.(row)}>
                {columns.map((c) => (
                  <Table.Td key={c.key} data-align={c.align} data-mono={c.mono || undefined} data-emphasis={c.emphasis || undefined}>
                    {c.cell(row)}
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </div>
  );
}
