'use client';

import { useRef, useState, type DragEvent } from 'react';
import { ChevronDown, FileImage, FileSpreadsheet, FileText, Loader2, Paperclip, Presentation, RotateCcw, Upload, X } from 'lucide-react';
import { BRIEF_FILE_ACCEPT, BRIEF_FILE_BYTES, BRIEF_FILES_MAX, type BriefFile } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { useUndo } from '@/lib/undo';

interface Pending {
  key: string;
  file: File;
  error?: string;
}

const ICON: Record<string, typeof FileText> = { image: FileImage, sheet: FileSpreadsheet, slides: Presentation };

const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Wizard → Brief: the files the client sent back (filled-in forms, RFPs, requirement sheets). Each is read by Claude
 * once, on upload; what it read is kept with the brief (and can be corrected here) and written into the deck.
 */
export function BriefFiles({
  files,
  onChange,
}: {
  files: BriefFile[];
  /** Takes an updater: files read after the PM moved on still land in the latest list. */
  onChange: (fn: (files: BriefFile[]) => BriefFile[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const undo = useUndo();
  const [pending, setPending] = useState<Pending[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const read = async (p: Pending) => {
    setPending((list) => list.map((x) => (x.key === p.key ? { ...x, error: undefined } : x)));
    try {
      const done = await api.readBriefFile(p.file);
      onChange((list) => [...list, done]);
      setPending((list) => list.filter((x) => x.key !== p.key));
    } catch (err) {
      setPending((list) => list.map((x) => (x.key === p.key ? { ...x, error: (err as Error).message } : x)));
    }
  };

  const add = (list: FileList | File[] | null) => {
    if (!list) return;
    const room = BRIEF_FILES_MAX - files.length - pending.length;
    const picked = [...list].slice(0, Math.max(0, room));
    const next: Pending[] = picked.map((file) => ({
      key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      error: file.size > BRIEF_FILE_BYTES ? `Over ${BRIEF_FILE_BYTES / 1024 / 1024} MB` : undefined,
    }));
    if (list.length > picked.length) {
      next.push({ key: `max-${Date.now()}`, file: new File([], `${list.length - picked.length} more`), error: `Up to ${BRIEF_FILES_MAX} files` });
    }
    setPending((p) => [...p, ...next]);
    next.filter((p) => !p.error).forEach(read);
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    add(e.dataTransfer.files);
  };

  const update = (id: string, patch: Partial<BriefFile>) => onChange((list) => list.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const busy = pending.some((p) => !p.error);

  return (
    <div className="brief-files">
      <div
        className={over ? 'brief-drop is-over' : 'brief-drop'}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <Paperclip size={18} />
        <div>
          <b>Drop the client’s files here</b>
          <span>Filled-in forms, RFPs, requirement sheets · PDF, Word, Excel, PowerPoint, text or photos · up to {BRIEF_FILES_MAX}</span>
        </div>
        <button type="button" className="tool-btn" onClick={() => input.current?.click()} disabled={files.length + pending.length >= BRIEF_FILES_MAX}>
          <Upload size={14} /> Add files
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept={BRIEF_FILE_ACCEPT}
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {(files.length > 0 || pending.length > 0) && (
        <ul className="brief-file-list">
          {files.map((f) => {
            const Icon = ICON[f.kind] ?? FileText;
            const shown = open === f.id;
            return (
              <li key={f.id} className={shown ? 'brief-file is-open' : 'brief-file'}>
                <div className="brief-file-row">
                  <Icon size={16} className="brief-file-icon" />
                  <div className="brief-file-name">
                    <b title={f.name}>{f.name}</b>
                    <span>
                      {f.summary || 'Read by Claude'} · {size(f.size)}
                    </span>
                  </div>
                  <button type="button" className="tool-btn ghost" onClick={() => setOpen(shown ? null : f.id)} aria-expanded={shown}>
                    What Claude read <ChevronDown size={14} />
                  </button>
                  <button type="button" className="icon-btn" title="Remove" aria-label={`Remove ${f.name}`} onClick={() => {
                      const at = files.indexOf(f);
                      onChange((list) => list.filter((x) => x.id !== f.id));
                      undo.offer(`Removed “${f.name}”`, () => onChange((list) => [...list.slice(0, at), f, ...list.slice(at)]));
                    }}>
                    <X size={15} />
                  </button>
                </div>
                {shown && (
                  <label className="brief-file-text">
                    <span className="field-label">Correct anything Claude got wrong: the deck is written from this text.</span>
                    <textarea className="field" rows={10} value={f.text} onChange={(e) => update(f.id, { text: e.target.value })} />
                  </label>
                )}
              </li>
            );
          })}
          {pending.map((p) => (
            <li key={p.key} className={p.error ? 'brief-file is-failed' : 'brief-file is-reading'}>
              <div className="brief-file-row">
                {p.error ? <FileText size={16} className="brief-file-icon" /> : <Loader2 size={16} className="spin brief-file-icon" />}
                <div className="brief-file-name">
                  <b title={p.file.name}>{p.file.name}</b>
                  <span>{p.error ?? 'Claude is reading it…'}</span>
                </div>
                {p.error && p.file.size > 0 && p.file.size <= BRIEF_FILE_BYTES && (
                  <button type="button" className="tool-btn ghost" onClick={() => read(p)}>
                    <RotateCcw size={14} /> Try again
                  </button>
                )}
                {p.error && (
                  <button type="button" className="icon-btn" title="Dismiss" aria-label="Dismiss" onClick={() => setPending((l) => l.filter((x) => x.key !== p.key))}>
                    <X size={15} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {busy && <p className="fine-note">You can go on: files still being read are added when Claude finishes, as long as this page stays open.</p>}
    </div>
  );
}
