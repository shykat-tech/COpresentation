import { GALLERY_SLOTS, type GalleryLayout, type WorkCoverLayout } from '@pm-deck/shared';

/** Tiny diagram of a gallery layout, for the template pickers. */
export function GalleryMini({ layout }: { layout: GalleryLayout }) {
  return (
    <span className={`mini mini-gal mini-${layout}`} aria-hidden>
      {Array.from({ length: GALLERY_SLOTS[layout] }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

/** Tiny diagram of a cover layout. */
export function CoverMini({ layout }: { layout: WorkCoverLayout }) {
  return (
    <span className={`mini mini-cover mini-${layout}`} aria-hidden>
      <b />
      <i />
    </span>
  );
}
