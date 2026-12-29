'use client';

import { fontById, textOn, type BrandKit } from '@pm-deck/shared';
import { cls } from '@/components/deck/elements';
import { useInkTone } from '@/lib/logos';

/** One client's brand as a tall band of its main color; the open one also shows its other colors, fonts and logo. */
export function BrandBand({ kit: k, open, onPoint, onEdit }: { kit: BrandKit; open: boolean; onPoint: () => void; onEdit?: () => void }) {
  const main = k.colors[0]?.hex ?? '#2a2b2e';
  const display = fontById(k.fonts.display);
  const body = k.fonts.body !== k.fonts.display ? fontById(k.fonts.body) : undefined;
  const ink = useInkTone(k.logos[0]?.src);
  return (
    <li className={cls('band', open && 'on')} style={{ background: main, color: textOn(main) }} onPointerEnter={(e) => e.pointerType === 'mouse' && onPoint()}>
      <button type="button" className="band-open" onClick={onEdit} onFocus={onPoint} disabled={!onEdit} aria-label={`Edit the brand of ${k.name}`} />
      <b className="band-name">{k.name}</b>
      <div className="band-more" aria-hidden={!open}>
        {k.logos[0] && (
          <span className="band-logo" style={{ background: ink === 'light' ? '#111214' : '#ffffff' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={k.logos[0].src} alt={`${k.name} logo`} />
          </span>
        )}
        <div className="band-fonts">
          <span style={{ fontFamily: display?.family }}>Aa</span>
          <small>{[display?.label, body?.label].filter(Boolean).join(' and ') || 'No fonts yet'}</small>
        </div>
      </div>
      <div className="band-colors">
        {k.colors.slice(1, 6).map((c, i) => (
          <span key={i} style={{ background: c.hex, color: textOn(c.hex) }} title={c.name}>
            <small>{c.hex}</small>
          </span>
        ))}
      </div>
    </li>
  );
}
