/**
 * How an approved edit affects the questions built on the item (AC-C20):
 * minor keeps them live and queues them for Gate 2; material holds them until Gate 2.
 */
export type EditImpact = "minor" | "material";
