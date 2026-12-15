import type { CSSProperties } from 'react';
import type { ImageCrop, MockupFrame } from '@pm-deck/shared';

/** CSS for a cropped picture: fill the frame, then zoom around the focus point. */
export function cropStyle(crop: ImageCrop | undefined): CSSProperties | undefined {
  if (!crop) return undefined;
  const at = `${(crop.x * 100).toFixed(2)}% ${(crop.y * 100).toFixed(2)}%`;
  return {
    objectFit: 'cover',
    objectPosition: at,
    transformOrigin: at,
    transform: crop.zoom > 1.001 ? `scale(${crop.zoom.toFixed(3)})` : undefined,
  };
}

/**
 * Device frames for references and case studies. When there is no screenshot yet
 * (src === '') we draw a skeleton preview so the slide still reads well. In
 * milestone 2 the reference repo fills `src` with an auto-captured section shot.
 */
export function Mockup({
  frame,
  src,
  alt,
  label,
  crop,
}: {
  frame: MockupFrame;
  src: string;
  alt: string;
  label?: string;
  crop?: ImageCrop;
}) {
  const screen = src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className="mock-img" loading="lazy" style={cropStyle(crop)} />
  ) : (
    <Skeleton label={label ?? alt} compact={frame === 'phone'} />
  );

  if (frame === 'none') return <div className={crop ? 'mock mock-none mock-cropped' : 'mock mock-none'}>{screen}</div>;

  if (frame === 'phone') {
    return (
      <div className="mock mock-phone">
        <div className="mock-phone-notch" />
        <div className="mock-screen">{screen}</div>
      </div>
    );
  }

  if (frame === 'laptop') {
    return (
      <div className="mock mock-laptop">
        <div className="mock-laptop-lid">
          <div className="mock-screen">{screen}</div>
        </div>
        <div className="mock-laptop-base" />
      </div>
    );
  }

  return (
    <div className="mock mock-browser">
      <div className="mock-bar">
        <i />
        <i />
        <i />
        <span className="mock-url" />
      </div>
      <div className="mock-screen">{screen}</div>
    </div>
  );
}

function Skeleton({ label, compact }: { label: string; compact?: boolean }) {
  return (
    <div className={compact ? 'skel skel-compact' : 'skel'}>
      <div className="skel-nav">
        <b />
        <span />
        <span />
        <span />
      </div>
      <div className="skel-hero">
        <span className="skel-title" />
        <span className="skel-line" />
        <span className="skel-line short" />
      </div>
      <div className="skel-grid">
        <span />
        <span />
        <span />
      </div>
      <em className="skel-label">{label}</em>
    </div>
  );
}
