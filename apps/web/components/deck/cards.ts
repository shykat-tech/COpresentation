import type { CSSProperties } from 'react';
import { CARD_KEY, ITEM_BOX_KEY, cleanBox, type CardStyle, type Content, type ElementBox } from '@pm-deck/shared';

const color = (c: string) => (c === 'accent' ? 'var(--accent)' : c === 'none' ? 'transparent' : c);

/**
 * A card look as CSS variables plus `data-cs` flags naming what is set, so only those properties override the
 * template (globals.css: `[data-cs~='bg']`…). The slide carries it for all its cards; a card carries its own,
 * which wins for what it sets.
 */
export function cardVars(st: CardStyle | undefined): { style: CSSProperties; 'data-cs': string } | null {
  if (!st || !Object.keys(st).length) return null;
  const v: Record<string, string> = {};
  const on: string[] = [];
  if (st.bg) {
    v['--cs-bg'] = color(st.bg);
    on.push('bg');
  }
  if (st.border) {
    v['--cs-line'] = st.border === 'none' ? 'transparent' : 'var(--accent)';
    on.push('line');
  }
  if (st.radius !== undefined) {
    v['--cs-r'] = `${st.radius}cqw`;
    on.push('r');
  }
  if (st.pad !== undefined) {
    v['--cs-pad'] = String(st.pad);
    on.push('pad');
  }
  if (st.shadow) {
    v['--cs-shadow'] = '0 1.6cqw 3.4cqw -1.2cqw rgba(0, 0, 0, 0.45)';
    on.push('shadow');
  }
  if (st.edge) {
    v['--cs-edge'] = color(st.edge);
    on.push('edge');
  }
  return on.length ? { style: v as CSSProperties, 'data-cs': on.join(' ') } : null;
}

/** A whole card's own place and size (moved / resized / rotated as one): CSS vars + `data-ib` tokens. */
function itemBox(box: ElementBox | undefined): { style: Record<string, string | number>; tokens: string } | null {
  const b = cleanBox(box);
  if (!b) return null;
  const style: Record<string, string | number> = {
    '--bx': `${b.x ?? 0}cqw`,
    '--by': `${b.y ?? 0}cqh`,
    '--br': `${b.rotate ?? 0}deg`,
    '--bs': b.scale ?? 1,
    '--bz': b.z ?? 0,
    '--bo': b.opacity ?? 1,
  };
  const on = ['box'];
  if (b.w !== undefined) {
    style['--bw'] = `${b.w}cqw`;
    on.push('bw');
  }
  if (b.h !== undefined) {
    style['--bh'] = `${b.h}cqh`;
    on.push('bh');
  }
  if (b.scale !== undefined) on.push('bs');
  if (b.z !== undefined) on.push('bz');
  if (b.opacity !== undefined) on.push('bo');
  return { style, tokens: on.join(' ') };
}

/**
 * Props for a card / item container in a block: it can be selected, moved and resized as one (`data-path` = the
 * item's path), the edit bar finds it (`data-item`), and it carries its own look and box. No className, so the
 * block keeps its own classes.
 */
export function cardProps(
  item: Content | undefined,
  path: string,
): { 'data-item': string; 'data-path': string; style?: CSSProperties; 'data-cs'?: string; 'data-ib'?: string } {
  const own = cardVars(item?.[CARD_KEY] as CardStyle | undefined);
  const box = itemBox(item?.[ITEM_BOX_KEY] as ElementBox | undefined);
  const out: ReturnType<typeof cardProps> = { 'data-item': path, 'data-path': path };
  if (own) Object.assign(out, own);
  if (box) {
    out.style = { ...(out.style ?? {}), ...box.style } as CSSProperties;
    out['data-ib'] = box.tokens;
  }
  return out;
}
