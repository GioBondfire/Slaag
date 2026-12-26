/** What the page must do when a parent hands this browser to the children (I50). */
export interface ParentTraces {
  /** Forgets every parent page and answer held in memory (router and query caches). */
  clearCaches(): void;
  /** Drops parent actions that were still waiting to be sent. */
  dropPendingActions(): void;
}

const CHANNEL = "slaag-child-mode";

/**
 * Hands over: the server ends the parent's sign-in first; only then does the page let go. Then a
 * full load of the profile picker replaces this page, so the back button can't return to it.
 */
export async function enterChildMode(handOver: () => Promise<unknown>, traces: ParentTraces, pickerUrl: string): Promise<void> {
  await handOver();
  traces.dropPendingActions();
  traces.clearCaches();
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage("entered");
  channel.close();
  window.location.replace(pickerUrl);
}

/** Every parent page calls this: when another tab hands over, or the browser shows a stored copy of this page, it leaves too. */
export function leaveWhenHandedOver(traces: ParentTraces, pickerUrl: string): () => void {
  const leave = () => {
    traces.dropPendingActions();
    traces.clearCaches();
    window.location.replace(pickerUrl);
  };
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = leave;
  // Back button: the browser may bring this page back from memory; load it afresh, as whoever is signed in now.
  const onShow = (e: PageTransitionEvent) => e.persisted && window.location.reload();
  window.addEventListener("pageshow", onShow);
  return () => {
    channel.close();
    window.removeEventListener("pageshow", onShow);
  };
}
