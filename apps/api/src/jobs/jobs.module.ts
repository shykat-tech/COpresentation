import { HttpException, Injectable, Logger, Module, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { BuildJob, JobStep } from '@pm-deck/shared';
import { plainError } from '../ai/claude-errors';

const JOB_TTL_MS = 2 * 60 * 60 * 1000;

/** Long work with steps (research, writing a deck, importing one), kept in memory and polled at `/builder/jobs/:id`. */
@Injectable()
export class JobsService {
  private readonly log = new Logger('Jobs');
  private readonly jobs = new Map<string, BuildJob>();

  get(id: string): BuildJob {
    const job = this.jobs.get(id);
    if (!job) throw new NotFoundException('This job is not running any more. Start it again.');
    return job;
  }

  start(kind: BuildJob['kind'], steps: Omit<JobStep, 'status'>[], run: (job: BuildJob) => Promise<void>): BuildJob {
    const now = Date.now();
    for (const [id, j] of this.jobs) if (now - Date.parse(j.startedAt) > JOB_TTL_MS) this.jobs.delete(id);
    const job: BuildJob = {
      id: randomUUID(),
      kind,
      status: 'running',
      steps: steps.map((s) => ({ ...s, status: 'waiting' })),
      startedAt: new Date().toISOString(),
    };
    this.jobs.set(job.id, job);
    run(job)
      .then(() => {
        job.status = 'done';
      })
      .catch((err: Error) => {
        // Our own messages explain themselves; anything else needs its trace to be found.
        this.log.warn(`${kind} job failed: ${err instanceof HttpException ? err.message : (err.stack ?? err.message)}`);
        job.status = 'failed';
        job.error = plainError(err, 'Something went wrong while making the deck. Try again.');
        for (const s of job.steps) if (s.status === 'running') s.status = 'failed';
      });
    return job;
  }

  async step<T>(job: BuildJob, key: string, fn: () => Promise<T>): Promise<T> {
    const s = job.steps.find((x) => x.key === key)!;
    s.status = 'running';
    try {
      const out = await fn();
      if (s.status === 'running') s.status = 'done';
      return out;
    } catch (err) {
      s.status = 'failed';
      s.detail = plainError(err, 'Something went wrong here');
      throw err;
    }
  }
}

@Module({ providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
