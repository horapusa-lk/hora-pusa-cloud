import { randomBytes } from 'node:crypto';

/** Tiny in-memory background job runner: long creations run on the server, the browser just polls (avoids proxy timeouts). */
export type Job = { id: string; user: string; title: string; status: 'running' | 'done' | 'error'; steps: string[]; progress?: { file: string; percent: number; done?: string; total?: string; speed?: string; eta?: string }; result?: unknown; error?: string; started: number };
const jobs = new Map<string, Job>();

export function startJob(user: string, title: string, fn: (j: { log: (s: string) => void; progress: (p: Job['progress']) => void }) => Promise<unknown>): Job {
  for (const [k, v] of jobs) if (Date.now() - v.started > 3 * 3600_000) jobs.delete(k);
  const job: Job = { id: randomBytes(8).toString('hex'), user, title, status: 'running', steps: [], started: Date.now() };
  jobs.set(job.id, job);
  fn({ log: (s) => job.steps.push(s), progress: (p) => (job.progress = p) })
    .then((r) => { job.result = r; job.status = 'done'; job.progress = undefined; })
    .catch((e) => { job.error = e instanceof Error ? e.message : String(e); job.status = 'error'; job.progress = undefined; });
  return job;
}
export const getJob = (id: string) => jobs.get(id);
