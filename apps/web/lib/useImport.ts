'use client';

import { useCallback, useState } from 'react';
import { api } from './api';
import { useJob } from '@/components/builder/useJob';

/**
 * One import: the file goes up, then its job is followed. Keep this where it outlives the dialog, so closing the
 * dialog doesn't stop or lose it. `save` off: the deck is only read and comes back on the job (`job.deck`).
 */
export function useImport(save = true) {
  const [uploading, setUploading] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const polled = useJob(jobId);
  const job = jobId ? polled.job : null;

  const reset = useCallback(() => {
    setJobId(null);
    setSendError(null);
  }, []);
  const send = useCallback(
    async (file: File) => {
      reset();
      setFileName(file.name);
      setUploading(file.name);
      try {
        setJobId((await api.importDeck(file, save)).id);
      } catch (err) {
        setSendError((err as Error).message);
      }
      setUploading(null);
    },
    [reset, save],
  );

  const error = sendError ?? polled.error;
  /** On its way: uploading, or being read. */
  const working = !!uploading || (!!jobId && !error && (!job || job.status === 'running'));
  return { uploading, fileName, job, jobId, error, working, send, reset };
}
