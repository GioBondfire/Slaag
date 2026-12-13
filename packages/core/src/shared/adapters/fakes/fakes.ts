import type { Clock } from "../../ports/clock.js";
import type { EnqueueOptions, Job, JobQueue } from "../../ports/job-queue.js";
import type { RandomSource } from "../../ports/random.js";

export class FixedClock implements Clock {
  constructor(private current: Date = new Date("2027-01-10T08:00:00Z")) {}
  now(): Date {
    return new Date(this.current);
  }
  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
  set(date: Date): void {
    this.current = new Date(date);
  }
}

export class RecordingJobQueue implements JobQueue {
  readonly jobs: { job: Job; options: EnqueueOptions | undefined }[] = [];
  readonly schedules: { name: string; cron: string; data: unknown }[] = [];

  async enqueue<D>(job: Job<D>, options?: EnqueueOptions): Promise<void> {
    if (options?.key && this.jobs.some((j) => j.job.name === job.name && j.options?.key === options.key)) return;
    this.jobs.push({ job, options });
  }
  async schedule<D>(name: string, cron: string, data: D): Promise<void> {
    this.schedules.push({ name, cron, data });
  }
  named(name: string): Job[] {
    return this.jobs.filter((j) => j.job.name === name).map((j) => j.job);
  }
  clear(): void {
    this.jobs.length = 0;
  }
}

/** Deterministic randomness: cycles through the given values. */
export class SequenceRandom implements RandomSource {
  private i = 0;
  constructor(private readonly values: number[] = [0]) {}
  next(): number {
    const v = this.values[this.i % this.values.length] ?? 0;
    this.i++;
    return v;
  }
}
