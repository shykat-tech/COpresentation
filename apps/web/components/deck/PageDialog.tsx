'use client';

import { useState, type DragEvent } from 'react';
import { FileCode2, Figma, Globe, Loader2, Upload, X } from 'lucide-react';
import { embedInfo, type ElementBox, type EmbedElement, type MockupFrame } from '@pm-deck/shared';
import { cls } from './elements';
import { takePageStill, uploadDesign } from './PageControls';

type Source = 'figma' | 'web' | 'site';

const SOURCES: { id: Source; name: string; desc: string; Icon: typeof Globe }[] = [
  { id: 'figma', name: 'Figma prototype', desc: 'A prototype or design link', Icon: Figma },
  { id: 'web', name: 'Website link', desc: 'A staging site or live page', Icon: Globe },
  { id: 'site', name: 'HTML design', desc: 'Upload a .zip or .html', Icon: FileCode2 },
];

const DEVICES: { id: MockupFrame; name: string; box: ElementBox }[] = [
  { id: 'laptop', name: 'Laptop', box: { x: 22, y: 10, w: 56 } },
  { id: 'browser', name: 'Browser', box: { x: 18, y: 12, w: 64 } },
  { id: 'phone', name: 'Phone', box: { x: 41, y: 6, w: 18 } },
  { id: 'none', name: 'No frame', box: { x: 12, y: 10, w: 76, h: 80 } },
];

/**
 * Insert → Prototype: a Figma prototype, a website or an uploaded HTML design, shown live in a device. It gets a
 * preview picture before it lands on the slide (the editor, thumbnails and the PDF show that).
 */
export function PageDialog({ onInsert, onClose }: { onInsert: (el: Partial<EmbedElement>) => void; onClose: () => void }) {
  const [source, setSource] = useState<Source>('figma');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [device, setDevice] = useState<MockupFrame>('laptop');
  const [step, setStep] = useState<'upload' | 'still' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const linkOk = !!embedInfo(url.trim());
  const ready = source === 'site' ? !!file : linkOk && (source !== 'figma' || /figma\.com\//i.test(url));

  const add = async () => {
    setError(null);
    try {
      const box = DEVICES.find((d) => d.id === device)!.box;
      const el: Partial<EmbedElement> = { url: '', frame: device, box, radius: device === 'none' ? 1 : undefined };
      if (source === 'site') {
        setStep('upload');
        el.site = await uploadDesign(file!);
      } else el.url = url.trim();
      setStep('still');
      try {
        el.poster = await takePageStill({ kind: 'embed', url: '', ...el } as EmbedElement);
      } catch {
        // No picture: it still works when presenting (it then starts live); the bar can take one later.
      }
      onInsert(el);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStep(null);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) setFile(f);
  };
  const busy = step !== null;

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal page-dialog" role="dialog" aria-modal="true" aria-labelledby="page-dialog-title">
        <header className="modal-head">
          <div>
            <h2 id="page-dialog-title">Add a prototype</h2>
            <p>Show work you already made for this client, live in a device. The audience can try it while you present.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body page-dialog-body">
          <div className="page-sources" role="radiogroup" aria-label="Where it comes from">
            {SOURCES.map(({ id, name, desc, Icon }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={source === id}
                className={cls('page-source', source === id && 'on')}
                onClick={() => setSource(id)}
              >
                <Icon size={18} />
                <strong>{name}</strong>
                <span>{desc}</span>
              </button>
            ))}
          </div>

          {source === 'site' ? (
            <label className={cls('page-drop', file && 'has-file')} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
              <input
                type="file"
                accept=".zip,.html,.htm,application/zip,text/html"
                hidden
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              <Upload size={20} />
              <strong>{file ? file.name : 'Drop a .zip or .html here, or click to choose'}</strong>
              <span>
                {file
                  ? `${(file.size / 1024 / 1024).toFixed(1)} MB`
                  : 'The built site with an index.html: a static build, Figma Sites, Framer or Webflow export. Up to 28 MB.'}
              </span>
            </label>
          ) : (
            <label className="regen-row">
              <span className="field-label">{source === 'figma' ? 'Figma link' : 'Website link'}</span>
              <input
                className="field"
                autoFocus
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={source === 'figma' ? 'https://www.figma.com/proto/…' : 'https://staging.client.com'}
                onKeyDown={(e) => e.key === 'Enter' && ready && !busy && void add()}
              />
              <small className="fine-note">
                {source === 'figma'
                  ? 'Share the file as “Anyone with the link can view”. A /proto/ link opens the prototype; a design link shows the canvas.'
                  : 'Some sites refuse to show inside another page; then Full screen and New tab still work.'}
              </small>
            </label>
          )}

          <div className="regen-row">
            <span className="field-label">Show it in</span>
            <div className="regen-chips" role="radiogroup" aria-label="Device">
              {DEVICES.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  role="radio"
                  aria-checked={device === d.id}
                  className={cls('regen-chip', device === d.id && 'on')}
                  onClick={() => setDevice(d.id)}
                >
                  {d.name}
                </button>
              ))}
            </div>
            <small className="fine-note">More devices (photo mockups, your own) are in the bar’s Mockup menu afterwards.</small>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="scene-code-foot">
          <button type="button" className="tool-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary-btn" onClick={() => void add()} disabled={!ready || busy}>
            {busy && <Loader2 size={14} className="spin" />}{' '}
            {step === 'upload' ? 'Uploading…' : step === 'still' ? 'Taking a picture…' : 'Add to slide'}
          </button>
        </footer>
      </div>
    </div>
  );
}
