'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { renameClient, setAt, type BuilderInput, type Deck, type Slide, type TemplateSummary } from '@pm-deck/shared';
import { Thumb } from '@/components/deck/Thumb';
import { previewDeck } from '../templates/TemplatePreview';

const isHex = (c?: string) => !!c && /^#[0-9a-f]{6}$/i.test(c);

/** The deck's cover while the client is being described: the template's own title slide with their name, color and logo. */
export function ClientCover({ template, input }: { template: TemplateSummary | undefined; input: BuilderInput }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { client, services, brandColor } = input;
  const deck = useMemo<Deck | null>(() => {
    const base = template && previewDeck(template);
    const cover = base?.slides[0];
    if (!base || !cover) return null;
    const name = client.name.trim() || 'Your client';
    const who = { ...client, name };
    let slide: Slide = renameClient(cover, base.client.name, who);
    if (cover.block === 'cover') {
      const pitch = services.map((s) => (s === 'tech' ? 'Website & app' : 'Brand & creative')).join(', ');
      slide = { ...slide, content: setAt(setAt(slide.content, 'title.value', name), 'subtitle.value', `${pitch} proposal`) };
    }
    return {
      ...base,
      client: who,
      theme: isHex(brandColor) ? { ...base.theme, brand: { ...base.theme.brand, primary: brandColor! } } : base.theme,
      slides: [slide],
    };
  }, [template, client, services, brandColor]);

  return (
    <div className="nd-cover-pic" ref={box}>
      {deck && width > 0 && <Thumb deck={deck} slide={deck.slides[0]} visible={deck.slides} number={1} width={width} eager />}
    </div>
  );
}
