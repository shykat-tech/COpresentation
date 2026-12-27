'use client';

import { useEffect, useRef, useState } from 'react';
import { ImageUp, Loader2, Plus, Trash2, X } from 'lucide-react';
import {
  GALLERY_LAYOUTS,
  GALLERY_SLOTS,
  WORK_COVER_LAYOUTS,
  canRemoveOption,
  optionKey,
  type GalleryLayout,
  type WorkGallery,
  type WorkInput,
  type WorkItem,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { refreshOptions, removeOption, useOptions } from '@/lib/options';
import { OptionInput } from '@/components/OptionInput';
import { useUndo } from '@/lib/undo';
import { deleteLater } from '@/lib/deleteLater';
import { uploadFile } from '@/lib/images';
import { LAYOUTS } from '@/components/deck/layouts';
import { cls } from '@/components/deck/elements';
import { CoverMini, GalleryMini } from './LayoutMini';
import { confirmDialog } from '@/lib/dialog';

type Draft = Required<WorkInput>;

const BLANK: Draft = {
  name: '',
  client: '',
  services: [],
  industry: '',
  year: '',
  url: '',
  color: '#1f1f24',
  cover: '',
  coverLayout: 'split',
  galleries: [],
};

const label = (block: 'caseStudy' | 'caseGallery', value: string) =>
  LAYOUTS[block]?.variants.find((v) => v.value === value) ?? { label: value, hint: '' };

/** Drag data type for moving an image between gallery slots. */
const SLOT_MIME = 'application/x-work-slot';

const newGallery = (): WorkGallery => ({
  id: Math.random().toString(36).slice(2, 10),
  layout: 'feature-left',
  images: [],
});

/** One image box: shows the picture, uploads on click or drop. */
function ImageSlot({
  src,
  onFiles,
  onClear,
  busy,
  className,
  emptyLabel = 'Add image',
  multiple,
  bg,
  dragId,
  onSwap,
}: {
  src: string;
  onFiles: (files: File[]) => void;
  onClear?: () => void;
  busy: boolean;
  className?: string;
  emptyLabel?: string;
  multiple?: boolean;
  bg?: string;
  /** Set to let this image be dragged onto another slot (and receive one): the two swap. */
  dragId?: string;
  onSwap?: (fromId: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className={cls('work-slot', className, !src && 'is-empty', over && 'is-over', dragging && 'is-dragging', dragId && src && 'is-draggable')}
      style={bg ? { background: bg } : undefined}
      draggable={!!(dragId && src && !busy)}
      onDragStart={(e) => {
        if (!dragId) return;
        e.dataTransfer.setData(SLOT_MIME, dragId);
        e.dataTransfer.effectAllowed = 'move';
        setDragging(true);
      }}
      onDragEnd={() => setDragging(false)}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = e.dataTransfer.types.includes(SLOT_MIME) ? 'move' : 'copy';
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const from = e.dataTransfer.getData(SLOT_MIME);
        if (from) {
          if (from !== dragId && !busy) onSwap?.(from);
          return;
        }
        const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
        if (files.length) onFiles(files);
      }}
    >
      <button type="button" className="work-slot-btn" onClick={() => input.current?.click()} disabled={busy}>
        {busy ? (
          <Loader2 size={18} className="spin" />
        ) : src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" draggable={false} />
        ) : (
          <span>
            <ImageUp size={16} /> {emptyLabel}
          </span>
        )}
      </button>
      {src && onClear && !busy && (
        <button type="button" className="tile-x work-slot-x" onClick={onClear} aria-label="Remove image">
          <X size={12} />
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple={multiple}
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </div>
  );
}

export function WorkEditor({
  work,
  onSaved,
  onDeleted,
  onClose,
}: {
  work: WorkItem | null;
  onSaved: (w: WorkItem) => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() =>
    work
      ? {
          name: work.name,
          client: work.client,
          services: work.services,
          industry: work.industry,
          year: work.year,
          url: work.url,
          color: work.color,
          cover: work.cover,
          coverLayout: work.coverLayout,
          galleries: work.galleries,
        }
      : { ...BLANK, galleries: [newGallery()] },
  );
  const services = useOptions('service');
  const [allServices, setAllServices] = useState(false);
  const [servicesText, setServicesText] = useState(draft.services.join('\n'));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [uploading, setUploading] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const undo = useUndo();
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };
  const setGallery = (id: string, patch: Partial<WorkGallery>) =>
    setDraft((d) => {
      setDirty(true);
      return { ...d, galleries: d.galleries.map((g) => (g.id === id ? { ...g, ...patch } : g)) };
    });

  /** Swap two gallery images, given as "galleryId:index" (works across gallery pages too). */
  const swap = (from: string, to: string) => {
    const parse = (k: string) => {
      const at = k.lastIndexOf(':');
      return { id: k.slice(0, at), i: Number(k.slice(at + 1)) };
    };
    const a = parse(from);
    const b = parse(to);
    setDraft((d) => {
      const lists = new Map(d.galleries.map((g) => [g.id, [...g.images]]));
      const la = lists.get(a.id);
      const lb = lists.get(b.id);
      if (!la || !lb) return d;
      while (la.length <= a.i) la.push('');
      while (lb.length <= b.i) lb.push('');
      [la[a.i], lb[b.i]] = [lb[b.i], la[a.i]];
      return { ...d, galleries: d.galleries.map((g) => ({ ...g, images: lists.get(g.id)! })) };
    });
    setDirty(true);
  };

  const close = async () => {
    if (dirty && !(await confirmDialog({ title: 'Close without saving?', message: 'Your changes to this work are lost.', confirmLabel: 'Discard changes', cancelLabel: 'Keep editing' }))) return;
    onClose();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** Upload files one by one; `place` puts each URL where it belongs as soon as it lands. */
  const upload = async (key: string, files: File[], place: (url: string, n: number) => void) => {
    setError(null);
    setUploading((u) => new Set(u).add(key));
    try {
      for (let n = 0; n < files.length; n++) place(await uploadFile(files[n]), n);
    } catch (err) {
      setError(`The picture wasn’t added. ${(err as Error).message}`);
    } finally {
      setUploading((u) => {
        const next = new Set(u);
        next.delete(key);
        return next;
      });
    }
  };

  const save = async () => {
    const body: WorkInput = {
      ...draft,
      services: servicesText.split('\n').map((s) => s.trim()).filter(Boolean),
      galleries: draft.galleries.map((g) => ({ ...g, images: g.images.filter(Boolean) })).filter((g) => g.images.length),
    };
    if (!body.name?.trim()) return setError('Give the work a name.');
    setBusy('save');
    setError(null);
    try {
      const saved = work ? await api.updateWork(work.id, body) : await api.addWork(body);
      setDirty(false);
      refreshOptions();
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const remove = () => {
    if (!work) return;
    deleteLater({ kind: 'work', id: work.id, path: `/works/${work.id}`, text: `Deleted “${work.name}”` });
    onDeleted();
  };

  const anyUpload = uploading.size > 0;
  // "What we did" from other works, one click to add.
  const lines = servicesText.split('\n').filter((l) => l.trim());
  const has = new Set(lines.map(optionKey));
  const usedBefore = services.filter((o) => !has.has(optionKey(o.value)));
  const addService = (value: string) => {
    setServicesText([...lines, value].join('\n'));
    setDirty(true);
  };

  return (
    <div className="lib-detail-wrap" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <aside className="lib-detail work-editor" role="dialog" aria-modal="true" aria-label={work ? `Work: ${work.name}` : 'New work'}>
        <header className="lib-detail-head">
          <div>
            <h2>{work ? work.name || 'Untitled work' : 'New work'}</h2>
            <p>Shown in decks as a cover slide plus one slide per gallery page.</p>
          </div>
          <button type="button" className="icon-btn" onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="lib-fields">
          <label>
            Project name
            <input className="field" value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="Bata Lighthouse" autoFocus={!work} />
          </label>
          <label>
            Client (shown as “by …”)
            <input className="field" value={draft.client} onChange={(e) => set({ client: e.target.value })} placeholder="Bata Global" />
          </label>
          <label>
            Industry
            <OptionInput kind="industry" value={draft.industry} onChange={(v) => set({ industry: v })} placeholder="Retail / E-commerce" />
          </label>
          <label>
            Year
            <input className="field" value={draft.year} onChange={(e) => set({ year: e.target.value })} placeholder="2024" />
          </label>
          <label className="wide">
            Website (optional)
            <input className="field" value={draft.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://" />
          </label>
          <label className="wide">
            What we did (one per line)
            <textarea
              className="field"
              rows={3}
              value={servicesText}
              onChange={(e) => {
                setServicesText(e.target.value);
                setDirty(true);
              }}
              placeholder={'Global UX/UI Design\nGlobal UX/UI Guideline Development'}
            />
          </label>
          {usedBefore.length > 0 && (
            <div className="used-before wide" role="group" aria-label="Used before">
              {usedBefore.slice(0, allServices ? undefined : 8).map((o) => (
                <span key={optionKey(o.value)} className="chip">
                  <button type="button" onClick={() => addService(o.value)}>
                    <Plus size={12} /> <span>{o.value}</span>
                  </button>
                  {canRemoveOption(o) && (
                    <button type="button" onClick={() => removeOption(o)} aria-label={`Remove “${o.value}” from the list`} title="Remove from the list">
                      <X size={12} />
                    </button>
                  )}
                </span>
              ))}
              {!allServices && usedBefore.length > 8 && (
                <button type="button" className="link-btn" onClick={() => setAllServices(true)}>
                  {usedBefore.length - 8} more
                </button>
              )}
            </div>
          )}
        </div>

        <section className="work-sec">
          <div className="work-sec-head">
            <h3>Cover</h3>
            <div className="color-row">
              <input type="color" value={draft.color} onChange={(e) => set({ color: e.target.value })} aria-label="Project color" />
              <input
                className="field"
                defaultValue={draft.color}
                key={draft.color}
                onBlur={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && set({ color: e.target.value.toLowerCase() })}
                aria-label="Project color hex"
              />
            </div>
          </div>
          <ImageSlot
            className="work-cover"
            src={draft.cover}
            bg={draft.color}
            busy={uploading.has('cover')}
            emptyLabel="Add cover image (devices mockup or photo)"
            onFiles={(files) => upload('cover', files.slice(0, 1), (url) => set({ cover: url }))}
            onClear={() => {
              const { cover } = draft;
              set({ cover: '' });
              undo.offer('Removed the cover picture', () => setDraft((d) => (d.cover ? d : { ...d, cover })));
            }}
          />
          <div className="mini-picker" role="radiogroup" aria-label="Cover template">
            {WORK_COVER_LAYOUTS.map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={draft.coverLayout === l}
                className={cls(draft.coverLayout === l && 'on')}
                onClick={() => set({ coverLayout: l })}
                title={label('caseStudy', l).hint}
              >
                <CoverMini layout={l} />
                {label('caseStudy', l).label}
              </button>
            ))}
          </div>
        </section>

        {draft.galleries.map((g, gi) => {
          const slots = GALLERY_SLOTS[g.layout];
          return (
            <section key={g.id} className="work-sec">
              <div className="work-sec-head">
                <h3>
                  Gallery page {gi + 1}
                  <small>Drag an image onto another to swap them</small>
                </h3>
                <button
                  type="button"
                  className="tool-btn"
                  onClick={() => {
                    set({ galleries: draft.galleries.filter((x) => x.id !== g.id) });
                    undo.offer(`Removed gallery page ${gi + 1}`, () => setDraft((d) => ({ ...d, galleries: d.galleries.some((x) => x.id === g.id) ? d.galleries : [...d.galleries.slice(0, gi), g, ...d.galleries.slice(gi)] })));
                  }}
                >
                  <Trash2 size={14} /> Remove page
                </button>
              </div>
              <div className="mini-picker" role="radiogroup" aria-label="Gallery template">
                {GALLERY_LAYOUTS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    role="radio"
                    aria-checked={g.layout === l}
                    className={cls(g.layout === l && 'on')}
                    onClick={() => setGallery(g.id, { layout: l as GalleryLayout })}
                    title={label('caseGallery', l).hint}
                  >
                    <GalleryMini layout={l} />
                    {label('caseGallery', l).label}
                  </button>
                ))}
              </div>
              <div className={cls('work-gallery', `gal-${g.layout}`)}>
                {Array.from({ length: slots }, (_, i) => (
                  <ImageSlot
                    key={i}
                    className="gal-tile"
                    src={g.images[i] ?? ''}
                    multiple
                    dragId={`${g.id}:${i}`}
                    onSwap={(from) => swap(from, `${g.id}:${i}`)}
                    busy={uploading.has(`${g.id}-${i}`)}
                    onFiles={(files) =>
                      upload(`${g.id}-${i}`, files.slice(0, slots - i), (url, n) =>
                        setDraft((d) => {
                          setDirty(true);
                          return {
                            ...d,
                            galleries: d.galleries.map((x) => {
                              if (x.id !== g.id) return x;
                              const images = [...x.images];
                              while (images.length < i + n) images.push('');
                              images[i + n] = url;
                              return { ...x, images };
                            }),
                          };
                        }),
                      )
                    }
                    onClear={() => {
                      const was = g.images[i];
                      setGallery(g.id, { images: g.images.map((s, j) => (j === i ? '' : s)) });
                      undo.offer('Removed the picture', () =>
                        setDraft((d) => ({ ...d, galleries: d.galleries.map((x) => (x.id === g.id && !x.images[i] ? { ...x, images: x.images.map((s, j) => (j === i ? was : s)) } : x)) })),
                      );
                    }}
                  />
                ))}
              </div>
              {g.images.filter(Boolean).length > slots && (
                <p className="lib-meta">
                  {g.images.filter(Boolean).length - slots} more image(s) are kept but not shown in this template.
                </p>
              )}
            </section>
          );
        })}

        <button type="button" className="tool-btn work-add-page" onClick={() => set({ galleries: [...draft.galleries, newGallery()] })}>
          <Plus size={14} /> Add gallery page
        </button>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <footer className="lib-detail-foot work-foot">
          {work && (
            <button type="button" className="tool-btn danger" onClick={remove} disabled={busy !== null}>
              <Trash2 size={14} /> Delete
            </button>
          )}
          <span className="work-foot-gap" />
          <button type="button" className="tool-btn" onClick={close}>
            Cancel
          </button>
          <button type="button" className="save-btn" onClick={save} disabled={busy !== null || anyUpload || (!dirty && !!work)}>
            {busy === 'save' ? <Loader2 size={14} className="spin" /> : null} {work ? 'Save changes' : 'Add to works'}
          </button>
        </footer>
      </aside>
    </div>
  );
}
