import { readFileSync } from 'fs';

/** Room left for the API itself: below this, the browser goes. */
const RESERVE = 48 * 1024 * 1024;
const EVERY_MS = 40;

/**
 * Watches the container's memory while the screenshot browser works, and calls `stop` just before it runs out.
 * Without it Linux picks what to kill when the limit is hit, and sometimes that is the API ("Can't reach the API"
 * for everyone, AI answers under way lost). Does nothing where there is no limit (a laptop) or no cgroup v2.
 * Returns a function that ends the watch.
 */
export function guardMemory(stop: () => void): () => void {
  let dir: string;
  let limit: number;
  try {
    dir = '/sys/fs/cgroup' + readFileSync('/proc/self/cgroup', 'utf8').trim().split('::')[1].replace(/\/$/, '');
    limit = Number(readFileSync(`${dir}/memory.max`, 'utf8')); // "max" (no limit) = NaN
  } catch {
    return () => undefined;
  }
  if (!Number.isFinite(limit)) return () => undefined;
  const timer = setInterval(() => {
    try {
      const stat = readFileSync(`${dir}/memory.stat`, 'utf8');
      const of = (key: string) => Number(new RegExp(`^${key} (\\d+)$`, 'm').exec(stat)?.[1] ?? 0);
      // Only what can't be given back: cached files don't count.
      if (of('anon') + of('shmem') + of('kernel') < limit - RESERVE) return;
    } catch {
      return;
    }
    clearInterval(timer);
    stop();
  }, EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
