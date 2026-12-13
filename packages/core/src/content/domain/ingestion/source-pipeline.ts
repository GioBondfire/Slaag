import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { ContentSettings } from "../content-settings.js";
import { contentEvent } from "../events.js";

export interface SourcePipelineState {
  /** One per source document: the ID is the source document's ID. */
  id: string;
  consecutiveFailures: number;
  paused: { at: Date; failures: number } | null;
}

/** Systemic protection: a source's pipeline pauses after repeated failures until a curator resumes it. */
export class SourcePipeline extends AggregateRoot<SourcePipelineState> {
  static restore(s: SourcePipelineState, r: number): SourcePipeline {
    return new SourcePipeline(s, r);
  }
  static start(sourceDocumentId: string): SourcePipeline {
    return new SourcePipeline({ id: sourceDocumentId, consecutiveFailures: 0, paused: null }, 0);
  }
  get paused(): boolean {
    return this.state.paused !== null;
  }
  get consecutiveFailures() {
    return this.state.consecutiveFailures;
  }
  recordFailure(at: Date): void {
    this.state.consecutiveFailures++;
    if (!this.paused && this.state.consecutiveFailures >= ContentSettings.retries.pauseAfterConsecutiveFailures) {
      this.state.paused = { at, failures: this.state.consecutiveFailures };
      this.raise(contentEvent("SourcePipelinePaused", at, { sourceDocumentId: this.id, consecutiveFailures: this.state.consecutiveFailures }));
    }
  }
  recordSuccess(): void {
    this.state.consecutiveFailures = 0;
  }
  resume(at: Date): void {
    if (!this.paused) return;
    this.state.paused = null;
    this.state.consecutiveFailures = 0;
    this.raise(contentEvent("SourcePipelineResumed", at, { sourceDocumentId: this.id }));
  }
}
