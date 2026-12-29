'use client';

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, FileUp, Info, Loader2, X } from 'lucide-react';
import type { BuildJob } from '@pm-deck/shared';
import { JobSteps } from '@/components/builder/parts';

/** The API takes no more in one file (apps/api/src/main.ts, nginx). */
const MAX_BYTES = 28 * 1024 * 1024;
const ACCEPT = '.html,.htm,.zip,.pdf';

/**
 * Decks page → Import: an HTML file, a PDF, or a zip of either (or of pictures) becomes a deck, page for page. The
 * page keeps the job (it goes on when this is closed); here it is picked, followed and opened. The editor's "Replace
 * the deck" is the same dialog with its own words and its own last step (`ready`, `action`).
 */
export function ImportDialog({
  uploading,
  job,
  error,
  onFile,
  onAgain,
  onOpen,
  onClose,
  title = 'Import a deck',
  intro = 'Each page becomes a slide that looks the same, with its texts, pictures and shapes ready to edit.',
  meanwhile = 'You can close this and carry on. The deck shows up in your list when it’s ready.',
  again = 'Import another',
  ready,
  action,
}: {
  /** Name of the file on its way to the API. */
  uploading: string | null;
  job: BuildJob | null;
  error: string | null;
  onFile: (file: File) => void;
  onAgain: () => void;
  /** Open the deck the import saved. */
  onOpen?: (deckId: string) => void;
  onClose: () => void;
  title?: string;
  intro?: string;
  /** While the file is read: what the person can do meanwhile. */
  meanwhile?: string;
  /** The button that starts over with another file. */
  again?: string;
  /** Once the file is read: shown above the notes. */
  ready?: ReactNode;
  /** Once the file is read: the main button, instead of "Open the deck". */
  action?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const picking = !uploading && !job;
  const failed = error ?? (job?.status === 'failed' ? (job.error ?? 'The import stopped. Try again.') : null);
  const done = job?.status === 'done';
  const saved = done ? job.deckId : undefined;

  const take = (list: FileList | null) => {
    const file = list?.[0];
    if (!file) return;
    if (list.length > 1) return setRefused('One file at a time. To bring in several as one deck, put them in a .zip.');
    if (/\.(pptx?|key|odp|docx?)$/i.test(file.name)) return setRefused('Save it as a PDF first, then import the PDF.');
    if (!/\.(html?|zip|pdf)$/i.test(file.name)) return setRefused('Import a .html, .zip or .pdf file.');
    if (file.size > MAX_BYTES) return setRefused(`That file is ${Math.ceil(file.size / 1024 / 1024)} MB. The limit is 28 MB: make its pictures smaller, or split it.`);
    setRefused(null);
    onFile(file);
  };
  // Dropped beside the box, the browser would open the file and leave the page.
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (picking) take(e.dataTransfer.files);
  };

  // On the page itself: a panel it is opened from (blurred or moving in) would hold it inside.
  return createPortal(
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()} onDragOver={(e) => (e.preventDefault(), picking && setOver(true))} onDragLeave={() => setOver(false)} onDrop={drop}>
      <div className="modal import-deck" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <header className="modal-head">
          <div>
            <h2 id="import-title">{title}</h2>
            <p>{intro}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">
          {picking && (
            <button type="button" className={over ? 'import-drop is-over' : 'import-drop'} onClick={() => input.current?.click()} autoFocus>
              <FileUp size={34} strokeWidth={1.2} />
              <b>Drop a file here, or choose one</b>
              <span>HTML, PDF or ZIP, up to 28 MB</span>
            </button>
          )}
          <input
            ref={input}
            type="file"
            hidden
            accept={ACCEPT}
            onChange={(e) => {
              take(e.target.files);
              e.target.value = '';
            }}
          />
          {picking && !refused && !failed && (
            <ul className="import-tips">
              <li>HTML gives the closest result. If you have the deck as both HTML and PDF, take the HTML.</li>
              <li>If an HTML file needs its pictures or styles beside it, zip the whole folder.</li>
            </ul>
          )}
          {uploading && (
            <p className="import-sending" role="status">
              <Loader2 size={15} className="spin" /> Uploading {uploading}…
            </p>
          )}
          {job && !(done && ready) && <JobSteps job={job} />}
          {job?.status === 'running' && <p className="import-hint">{meanwhile}</p>}
          {done && ready}
          {done && !!job?.notes?.length && (
            <div className="import-notes">
              <h3>
                <Info size={14} /> Good to know
              </h3>
              <ul>
                {job.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </div>
          )}
          {(refused || failed) && (
            <p className="form-error" role="alert">
              {refused ?? failed}
            </p>
          )}
        </div>
        {(done || (failed && !picking)) && (
          <footer className="scene-code-foot">
            <button type="button" className="tool-btn" onClick={onAgain}>
              {again}
            </button>
            {done && action}
            {saved && onOpen && (
              <button type="button" className="save-btn" onClick={() => onOpen(saved)} autoFocus>
                Open the deck <ArrowRight size={14} />
              </button>
            )}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
