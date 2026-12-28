'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, FileUp, Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useJob } from '@/components/builder/useJob';
import { ImportDialog } from './ImportDialog';

/** The Import button of the Decks page. It keeps the job, so closing the dialog doesn't stop or lose it. */
export function ImportDeck({ onImported }: { onImported: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const { job, error } = useJob(jobId);

  const reset = () => (setJobId(null), setSendError(null));
  const send = async (file: File) => {
    reset();
    setUploading(file.name);
    try {
      setJobId((await api.importDeck(file)).id);
    } catch (err) {
      setSendError((err as Error).message);
    }
    setUploading(null);
  };

  const told = useRef<string | null>(null);
  const done = job?.status === 'done';
  useEffect(() => {
    if (!done || !jobId || told.current === jobId) return;
    told.current = jobId;
    onImported();
  }, [done, jobId, onImported]);

  const working = !!uploading || (!!jobId && !error && (!job || job.status === 'running'));
  const close = useCallback(() => {
    setOpen(false);
    if (!working) reset();
  }, [working]);

  return (
    <>
      <button type="button" className="page-cta is-quiet" onClick={() => setOpen(true)}>
        {working ? <Loader2 size={15} className="spin" /> : done ? <Check size={15} /> : <FileUp size={15} />}
        {working ? 'Importing…' : done ? 'Import ready' : 'Import'}
      </button>
      {open && (
        <ImportDialog
          uploading={uploading}
          job={jobId ? job : null}
          error={sendError ?? error}
          onFile={send}
          onAgain={reset}
          onOpen={(id) => router.push(`/decks/${id}`)}
          onClose={close}
        />
      )}
    </>
  );
}
