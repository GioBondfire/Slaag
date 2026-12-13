import type { PgBoss } from "pg-boss";
import type { EnqueueOptions, Job, JobHandler, JobQueue } from "../../ports/job-queue.js";

/** The job service over pg-boss (TECH-STACK.md › Background jobs); the only file that knows pg-boss. */
export class PgBossJobQueue implements JobQueue {
  constructor(private readonly boss: PgBoss) {}

  private async ensure(name: string): Promise<void> {
    await this.boss.createQueue(name).catch(() => undefined);
  }

  async enqueue<D>(job: Job<D>, options: EnqueueOptions = {}): Promise<void> {
    await this.ensure(job.name);
    await this.boss.send(job.name, job.data as object, {
      ...(options.key ? { singletonKey: options.key } : {}),
      ...(options.startAfter ? { startAfter: options.startAfter } : {}),
      ...(options.retryLimit !== undefined ? { retryLimit: options.retryLimit } : {}),
    });
  }

  async schedule<D>(name: string, cron: string, data: D): Promise<void> {
    await this.ensure(name);
    await this.boss.schedule(name, cron, data as object);
  }

  async handle<D>(name: string, handler: JobHandler<D>): Promise<void> {
    await this.ensure(name);
    await this.boss.work<D>(name, async (jobs) => {
      for (const j of jobs) await handler(j.data);
    });
  }
}
