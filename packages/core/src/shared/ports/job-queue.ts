export interface Job<D = unknown> {
  readonly name: string;
  readonly data: D;
}

export interface EnqueueOptions {
  /** De-duplication key: a second job with the same name and key is not queued while the first is pending. */
  key?: string;
  /** Run no earlier than this. */
  startAfter?: Date;
  /** Retries for steps with no AI cost (RetryPolicy decides; the queue only executes). */
  retryLimit?: number;
}

/** The framework-free job service (TECH-STACK.md › Background jobs). */
export interface JobQueue {
  enqueue<D>(job: Job<D>, options?: EnqueueOptions): Promise<void>;
  /** A recurring job on a cron schedule. */
  schedule<D>(name: string, cron: string, data: D): Promise<void>;
}

export type JobHandler<D = unknown> = (data: D) => Promise<unknown>;
