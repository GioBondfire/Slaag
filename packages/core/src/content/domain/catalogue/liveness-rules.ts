/**
 * Liveness rules (ARCHITECTURE.md › the live catalogue):
 * - a fact is live while its core version is approved and it is not held or retired;
 * - an anchor while its own version is approved (not held or retired) and its fact is live;
 * - a link while both its facts are live;
 * - a question while its own approved version is not held or retired, its facts' cores are live
 *   and the anchors it was written from are live (anchors in other sources don't matter);
 * - an exhibit is learner-visible while its source is open or it has an approved open alternative.
 */
export const LivenessRules = {
  fact(f: { available: boolean }): boolean {
    return f.available;
  },
  anchor(a: { available: boolean }, factLive: boolean): boolean {
    return a.available && factLive;
  },
  link(sourceFactLive: boolean, targetFactLive: boolean): boolean {
    return sourceFactLive && targetFactLive;
  },
  question(q: { available: boolean }, factsLive: readonly boolean[], anchorsLive: readonly boolean[]): boolean {
    return q.available && factsLive.length > 0 && factsLive.every(Boolean) && anchorsLive.length > 0 && anchorsLive.every(Boolean);
  },
  exhibit(sourceOpen: boolean, alternativeLive: boolean): boolean {
    return sourceOpen || alternativeLive;
  },
};
