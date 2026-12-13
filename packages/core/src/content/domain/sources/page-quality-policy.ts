/** What reading reports about a page's image quality. */
export interface QualityReport {
  /** 0–1: how confidently the page could be read. */
  legibility: number;
  issues: { kind: "blur" | "skew" | "glare" | "cut_off"; severe: boolean }[];
}

export type QualityResult = { readable: true } | { readable: false; reasons: ("blur" | "skew" | "glare" | "cut_off" | "low_legibility")[] };

/**
 * Whether a read page is usable or flagged for re-photographing (AC-C4). Content problems are
 * never retried. Flagged when any issue is severe or legibility is below the threshold.
 */
export const PageQualityPolicy = {
  minimumLegibility: 0.6,
  judge(report: QualityReport): QualityResult {
    const reasons: ("blur" | "skew" | "glare" | "cut_off" | "low_legibility")[] = report.issues.filter((i) => i.severe).map((i) => i.kind);
    if (report.legibility < this.minimumLegibility) reasons.push("low_legibility");
    return reasons.length === 0 ? { readable: true } : { readable: false, reasons: [...new Set(reasons)] };
  },
};
