'use client';

import { useEffect, useState } from 'react';
import type { BuildJob } from '@pm-deck/shared';
import { api } from '@/lib/api';

/** Poll a builder job every 1.5 s until it finishes. */
export function useJob(id: string | null) {
  const [job, setJob] = useState<BuildJob | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setJob(null);
    setError(null);
    if (!id) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const j = await api.job(id);
        if (stop) return;
        setJob(j);
        if (j.status === 'running') timer = setTimeout(tick, 1500);
      } catch (err) {
        if (!stop) setError((err as Error).message);
      }
    };
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id]);

  return { job, error };
}
