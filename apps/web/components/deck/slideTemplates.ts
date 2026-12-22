import {
  applyDesign,
  blankSlide,
  similarSlides,
  FREE_KEY,
  isElement,
  sampleDeck,
  presetWidget,
  WIDGET_PRESETS,
  type WidgetPresetKind,
  type BlockType,
  type ContentNode,
  type Deck,
  type Slide,
  type TextElement,
  type TextRole,
} from '@pm-deck/shared';

/** What the "Add slide" picker offers: one template per kind of slide, from the sample deck. */
export interface SlideTemplate {
  block: BlockType;
  name: string;
  desc: string;
  /** Where it sits among the body slides of the picker (title, section break and closing slides group by type). */
  group: 'Opening' | 'COdesign' | 'Client pitch' | 'Investment' | 'Interactive';
  slide: Slide;
}

const INFO: Partial<Record<BlockType, Omit<SlideTemplate, 'block' | 'slide'>>> = {
  cover: { name: 'Cover', desc: 'Title, client and project', group: 'Opening' },
  brandHero: { name: 'COdesign hero', desc: 'Our brand statement', group: 'Opening' },
  about: { name: 'About COdesign', desc: 'Who we are', group: 'Opening' },
  contents: { name: 'Contents', desc: 'Lists the deck’s sections', group: 'Opening' },
  divider: { name: 'Section divider', desc: 'Starts a new section', group: 'Opening' },
  clientele: { name: 'Clientele', desc: 'Logos of our clients', group: 'COdesign' },
  services: { name: 'Services', desc: 'What we offer', group: 'COdesign' },
  awards: { name: 'Awards', desc: 'Recognition', group: 'COdesign' },
  caseStudy: { name: 'Case study', desc: 'A past project cover', group: 'COdesign' },
  features: { name: 'Feature stats', desc: 'Three numbers that prove a point', group: 'COdesign' },
  feature: { name: 'Feature', desc: 'One strength, with an image', group: 'COdesign' },
  workflow: { name: 'Workflow', desc: 'How the project runs', group: 'COdesign' },
  brief: { name: 'Brief', desc: 'Objective and audiences', group: 'Client pitch' },
  tone: { name: 'Tone of voice', desc: 'Two voice options', group: 'Client pitch' },
  whatWeBuild: { name: 'What we build', desc: 'Options and our pick', group: 'Client pitch' },
  references: { name: 'References', desc: 'Sites from the library', group: 'Client pitch' },
  sitemap: { name: 'Sitemap', desc: 'Proposed pages', group: 'Client pitch' },
  techStack: { name: 'Tech stack', desc: 'Tools we’ll use', group: 'Client pitch' },
  budget: { name: 'Budget', desc: 'Costs and timeline', group: 'Investment' },
  terms: { name: 'Terms', desc: 'Payment and conditions', group: 'Investment' },
  contact: { name: 'Contact', desc: 'How to reach us', group: 'Investment' },
};

/** Slides written for the sample client: their text becomes placeholders, never another client's words. */
const CLIENT_BLOCKS = new Set<BlockType>([
  'cover',
  'brief',
  'tone',
  'whatWeBuild',
  'sitemap',
  'techStack',
  'budget',
  'divider',
]);

const PLACEHOLDER: Record<TextRole, string> = {
  eyebrow: 'Label',
  title: 'Add a title',
  subtitle: 'Add a subtitle',
  body: 'Add your text',
  label: 'Label',
  quote: 'Add a quote',
  stat: '—',
};

function mapText(node: ContentNode, fn: (el: TextElement) => TextElement): ContentNode {
  if (isElement(node)) return node.kind === 'text' ? fn(node) : node;
  if (Array.isArray(node)) return node.map((n) => mapText(n, fn));
  if (node && typeof node === 'object') {
    const out: Record<string, ContentNode> = {};
    for (const [k, v] of Object.entries(node)) out[k] = mapText(v, fn);
    return out;
  }
  return node;
}

const INTERACTIVE_HEADS: Record<WidgetPresetKind, { eyebrow: string; title: string }> = {
  pricing: { eyebrow: 'Investment', title: 'Build your project' },
  stepper: { eyebrow: 'Process', title: 'How we will work' },
  compare: { eyebrow: 'Options', title: 'Two ways to build it' },
  options: { eyebrow: 'Direction', title: 'Pick a direction' },
};

export const SLIDE_TEMPLATES: SlideTemplate[] = (() => {
  const seen = new Set<BlockType>();
  const out: SlideTemplate[] = [
    { block: 'blank', name: 'Blank', desc: 'An empty slide to build freely', group: 'Opening', slide: blankSlide() },
  ];
  out.push({ block: 'blank', name: 'Prototype', desc: 'A Figma or HTML design to try, in a laptop', group: 'Client pitch', slide: prototypeSlide() });
  for (const w of WIDGET_PRESETS)
    out.push({ block: 'blank', name: w.label, desc: w.hint, group: 'Interactive', slide: interactiveSlide(w.kind) });
  for (const slide of sampleDeck.slides) {
    const info = INFO[slide.block];
    if (!info || seen.has(slide.block)) continue;
    seen.add(slide.block);
    out.push({ block: slide.block, slide, ...info });
  }
  return out;
})();

/** A fresh copy of a template for `deck`: new id, shown, no works link, client text replaced. */
export function slideFromTemplate(t: SlideTemplate, deck: Deck): Slide {
  const sampleName = sampleDeck.client.name;
  const short = sampleName.split(' ')[0];
  const swap = (s: string) =>
    s
      .split(sampleName)
      .join(deck.client.name)
      .split(short)
      .join(deck.client.name.split(' ')[0] || deck.client.name);
  const placeholders = CLIENT_BLOCKS.has(t.block);
  const content = mapText(structuredClone(t.slide.content), (el) => {
    const { rich: _rich, ...rest } = el;
    return { ...rest, value: placeholders ? PLACEHOLDER[el.role] : swap(el.value) };
  }) as Slide['content'];
  const { workId: _workId, ...slide } = structuredClone(t.slide);
  return fitToDeck(
    {
      ...slide,
      id: `${t.block}-${Math.random().toString(36).slice(2, 8)}`,
      label: t.name,
      hidden: false,
      content,
    },
    deck,
  );
}

/** A new slide in the design the deck already gives slides like it (its section breaks, its feature slides…). */
export function fitToDeck(slide: Slide, deck: Deck): Slide {
  const like = similarSlides(deck, slide);
  const model = like.find((s) => !s.hidden) ?? like[0];
  return model ? applyDesign(model, slide) : slide;
}

/**
 * A slide for work already made for the client: a short intro and an empty page element in a laptop (the bar's
 * page tools add the Figma link or HTML upload).
 */
function prototypeSlide(): Slide {
  return {
    ...blankSlide(),
    label: 'Prototype',
    content: {
      [FREE_KEY]: [
        { kind: 'text', role: 'eyebrow', value: 'Prototype', box: { x: 7, y: 16, w: 26 } },
        { kind: 'text', role: 'title', value: 'See it working', box: { x: 7, y: 23, w: 28 } },
        {
          kind: 'text',
          role: 'body',
          value: 'An early version of the new site. Click Try it to use it, or open it full screen.',
          box: { x: 7, y: 46, w: 26 },
        },
        { kind: 'embed', url: '', frame: 'laptop', box: { x: 38, y: 14, w: 56 } },
      ],
    },
  };
}

/** A slide around a built-in widget: a heading, then the widget (its own title off: the slide's heading says it). */
function interactiveSlide(kind: WidgetPresetKind): Slide {
  const w = presetWidget(kind);
  if (w.preset && 'title' in w.preset.data) w.preset = { ...w.preset, data: { ...w.preset.data, title: '' } } as typeof w.preset;
  const head = INTERACTIVE_HEADS[kind];
  return {
    ...blankSlide(),
    label: WIDGET_PRESETS.find((p) => p.kind === kind)!.label,
    content: {
      [FREE_KEY]: [
        { kind: 'text', role: 'eyebrow', value: head.eyebrow, box: { x: 7, y: 10, w: 40 } },
        { kind: 'text', role: 'title', value: head.title, box: { x: 7, y: 15, w: 70 } },
        { ...w, box: { x: 7, y: 33, w: 86, h: 58 } },
      ],
    },
  };
}
