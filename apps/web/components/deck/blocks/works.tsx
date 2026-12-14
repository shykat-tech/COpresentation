'use client';

import { GALLERY_SLOTS, type GalleryLayout, type ImageElement, type TextElement } from '@pm-deck/shared';
import { useSlide } from '../context';
import { cls, Img, T } from '../elements';
import { layoutOf } from '../layouts';
import { Wordmark } from './intro';

/** Case study cover: project name, client, what we did, and a hero image, in one of four layouts. */
export function CaseStudy() {
  const { get, slide } = useSlide();
  const { variant } = layoutOf(slide);
  const tags = (get<TextElement[]>('tags') ?? []) as TextElement[];
  const by = get<TextElement>('by');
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
      <Wordmark className="case-mark" />
    </div>
  );
}

const empty = (alt: string): ImageElement => ({ kind: 'image', src: '', alt, frame: 'none' });

/** Case study images, edge to edge, in a fixed arrangement (one large + two, a grid, a row…). */
export function CaseGallery() {
  const { get, slide, editable, update, select } = useSlide();
  const { variant } = layoutOf(slide);
  const slots = GALLERY_SLOTS[variant as GalleryLayout] ?? 3;
  const images = ((get<ImageElement[]>('images') ?? []) as ImageElement[]).filter(Boolean);
  const hidden = images.length - slots;

  const addAt = (i: number) => {
    const next = [...images];
    while (next.length <= i) next.push(empty(`Image ${next.length + 1}`));
    update('images', next);
    select(`images.${i}`);
  };

  return (
    <div className={cls('b-gallery', `gal-${variant}`)}>
      {Array.from({ length: slots }, (_, i) => (
        <div key={i} className="gal-tile">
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
