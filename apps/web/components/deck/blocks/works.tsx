'use client';

import { useState } from 'react';
import { GALLERY_SLOTS, type GalleryLayout, type ImageElement, type TextElement } from '@pm-deck/shared';
import { useSlide } from '../context';
import { cls, Img, Mark, T } from '../elements';
import { layoutOf } from '../layouts';
import { imageSrc, pickImage } from '@/lib/images';
import { Wordmark } from './intro';

/** Case study cover: project name, client, what we did, and a hero image, in one of four layouts. */
export function CaseStudy() {
  const { get, slide } = useSlide();
  const { variant } = layoutOf(slide);
  const tags = (get<TextElement[]>('tags') ?? []) as TextElement[];
  const by = get<TextElement>('by');
  if (variant === 'image') {
    const src = get<ImageElement>('image')?.src;
    return (
      <div className="b-case case-image">
        <NarrowBlur src={src} />
        <div className="case-media">
          <Img p="image" />
        </div>
      </div>
    );
  }
  return (
    <div className={cls('b-case', `case-${variant}`)}>
      <div className="stagger case-copy">
        <T p="name" as="h2" className="case-name" />
        {(by?.value || slide.workId === undefined) && <T p="by" className="case-by" />}
        <ul className="case-tags">
          {tags.map((_, i) => (
            <li key={i}>
              <T p={`tags.${i}`} as="span" />
            </li>
          ))}
        </ul>
      </div>
      <div className="case-media">
        <Img p="image" />
      </div>
      <Mark p="deco.mark" className="case-mark">
        <Wordmark />
      </Mark>
    </div>
  );
}

/**
 * On phones a lone picture rarely fills the tall screen: a blurred, darkened copy of it fills the slide
 * behind it (CSS shows it only on narrow slides).
 */
function NarrowBlur({ src }: { src?: string }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="narrow-blur" src={src} alt="" aria-hidden draggable={false} />;
}

/** Drag data type for moving an image between gallery tiles. */
const SLOT_MIME = 'application/x-gallery-slot';

const empty = (alt: string): ImageElement => ({ kind: 'image', src: '', alt, frame: 'none' });

/** Case study images, edge to edge, in a fixed arrangement (one large + two, a grid, a row…). */
export function CaseGallery() {
  const { get, slide, editable, update, select } = useSlide();
  const { variant } = layoutOf(slide);
  const slots = GALLERY_SLOTS[variant as GalleryLayout] ?? 3;
  const images = ((get<ImageElement[]>('images') ?? []) as ImageElement[]).filter(Boolean);
  const hidden = images.length - slots;
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  /** Swap the images in two slots (an empty slot just receives the image). */
  const swap = (a: number, b: number) => {
    if (a === b) return;
    const next = [...images];
    while (next.length <= Math.max(a, b)) next.push(empty(`Image ${next.length + 1}`));
    [next[a], next[b]] = [next[b], next[a]];
    update('images', next);
    select(null);
  };

  /** An empty slot: straight to the file picker, the picture lands in that slot. */
  const addAt = (i: number) => {
    const next = [...images];
    while (next.length <= i) next.push(empty(`Image ${next.length + 1}`));
    update('images', next);
    select(`images.${i}`);
    void pickImage().then(async (file) => {
      if (!file) return;
      update(`images.${i}`, { ...next[i], src: await imageSrc(file) });
    });
  };

  return (
    <div className={cls('b-gallery', `gal-${variant}`)}>
      {slots === 1 && <NarrowBlur src={images[0]?.src} />}
      {Array.from({ length: slots }, (_, i) => (
        <div
          key={i}
          className={cls('gal-tile', drag === i && 'is-dragging', over === i && drag !== i && 'is-over', editable && images[i]?.src && 'is-draggable')}
          draggable={editable && !!images[i]?.src}
          onDragStart={(e) => {
            e.dataTransfer.setData(SLOT_MIME, String(i));
            e.dataTransfer.effectAllowed = 'move';
            setDrag(i);
          }}
          onDragEnd={() => {
            setDrag(null);
            setOver(null);
          }}
          onDragOver={(e) => {
            if (!editable || !e.dataTransfer.types.includes(SLOT_MIME)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setOver(i);
          }}
          onDragLeave={() => setOver((o) => (o === i ? null : o))}
          onDrop={(e) => {
            const from = e.dataTransfer.getData(SLOT_MIME);
            if (!from) return;
            e.preventDefault();
            setOver(null);
            swap(Number(from), i);
          }}
        >
          {images[i] ? (
            <Img p={`images.${i}`} />
          ) : editable ? (
            <button
              type="button"
              className="add-img gal-add"
              onClick={(e) => {
                e.stopPropagation();
                addAt(i);
              }}
            >
              + Add image
            </button>
          ) : null}
        </div>
      ))}
      {editable && hidden > 0 && (
        <span className="gal-note">
          {hidden} more image{hidden > 1 ? 's' : ''} not shown in this layout
        </span>
      )}
    </div>
  );
}
