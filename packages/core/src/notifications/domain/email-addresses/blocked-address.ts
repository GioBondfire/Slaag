/** `doesNotExist` stops everything; after a `complaint` only essential emails go out (N21). */
export type BlockReason = "doesNotExist" | "complaint";

export interface BlockedAddress {
  /** Keyed hash; the address itself is never kept (N12). */
  addressHash: string;
  reason: BlockReason;
  since: Date;
  lastReportedAt: Date;
}

/** A later complaint never softens an address that doesn't exist. */
export function blocked(current: BlockedAddress | undefined, addressHash: string, reason: BlockReason, at: Date): BlockedAddress {
  if (!current) return { addressHash, reason, since: at, lastReportedAt: at };
  return { ...current, reason: current.reason === "doesNotExist" ? "doesNotExist" : reason, lastReportedAt: at > current.lastReportedAt ? at : current.lastReportedAt };
}
