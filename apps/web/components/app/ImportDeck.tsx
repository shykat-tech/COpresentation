'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, FileUp, Loader2 } from 'lucide-react';
import { useImport } from '@/lib/useImport';
import { ImportDialog } from './ImportDialog';

/** The Import button of the Decks page. It keeps the job, so closing the dialog doesn't stop or lose it. */
export function ImportDeck({ onImported }: { onImported: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { uploading, job, jobId, error, working, send, reset } = useImport();

  const told = useRef<string | null>(null);
  const done = job?.status === 'done';
  useEffect(() => {
    if (!done || !jobId || told.current === jobId) return;
    told.current = jobId;
    onImported();
  }, [done, jobId, onImported]);

  const close = useCallback(() => {
    setOpen(false);
    if (!working) reset();
  }, [working, reset]);

  return (
    <>
      <button type="button" className="page-cta is-quiet" onClick={() => setOpen(true)}>
        {working ? <Loader2 size={15} className="spin" /> : done ? <Check size={15} /> : <FileUp size={15} />}
        {working ? 'Importing…' : done ? 'Import ready' : 'Import'}
      </button>
      {open && (
        <ImportDialog
          uploading={uploading}
          job={job}
          error={error}
          onFile={(file) => void send(file)}
          onAgain={reset}
          onOpen={(id) => router.push(`/decks/${id}`)}
          onClose={close}
        />
      )}
    </>
  );
}
