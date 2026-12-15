import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { DEVICE_SCENES, DeckElement, ICON_NAMES, IconName, LINEART_NAMES, isElement, sceneOf } from '@pm-deck/shared';

export interface EditElementRequest {
  element: DeckElement;
  instruction: string;
  context?: {
    client?: string;
    industry?: string;
    block?: string;
    slideText?: string;
    research?: string;
    brief?: string;
  };
}

const SYSTEM = `You edit one element of a COdesign client pitch deck.
COdesign is a Dhaka-based design and technology studio. Decks are calm, confident and easy to read.
You receive the element as JSON, some slide context, and the user's instruction.
Return ONLY the updated element as a single JSON object with the same "kind". No prose, no code fences.
Rules:
- text: keep "role"; change only "value". Keep roughly the original length unless asked otherwise. No markdown.
- button: change "label" and/or "href".
- icon: "name" must be one of: ${ICON_NAMES.join(', ')}.
- lineart: "name" must be one of: ${LINEART_NAMES.join(', ')}.
- image: you may change "alt", "frame" (none, or a photo scene: ${DEVICE_SCENES.map((d) => `scene:${d.id} = ${d.label}`).join(', ')}) and "href". Keep "src" unless the user gives a new image URL.`;

@Injectable()
export class AiService {
  private client: Anthropic | null = null;

  get model() {
    return process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
  }

  get configured() {
    return Boolean(process.env.ANTHROPIC_API_KEY);
  }

  private get anthropic() {
    if (!this.configured) {
      throw new ServiceUnavailableException('Claude API is not connected. Add ANTHROPIC_API_KEY to apps/api/.env.');
    }
    this.client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    return this.client;
  }

  async editElement(req: EditElementRequest): Promise<DeckElement> {
    if (!isElement(req?.element) || !req.instruction?.trim()) {
      throw new BadRequestException('element and instruction are required');
    }
    const original = req.element;
    // Never ship uploaded image bytes to the model.
    const forModel =
      original.kind === 'image' && original.src.startsWith('data:')
        ? { ...original, src: '[uploaded image]' }
        : original;

    const msg = await this.anthropic.messages.create({
      model: this.model,
      max_tokens: 800,
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: JSON.stringify({
            element: forModel,
            context: Object.fromEntries(
              Object.entries(req.context ?? {})
                .filter(([, v]) => typeof v === 'string' && v)
                .map(([k, v]) => [k, (v as string).slice(0, 4000)]),
            ),
            instruction: req.instruction.trim(),
          }),
        },
      ],
    });

    const text = msg.content
      .map((b) => (b.type === 'text' ? b.text : ''))
      .join('')
      .trim();
    return this.validate(original, this.parse(text));
  }

  /**
   * Pick the section of a web page that is most useful as a design reference.
   * Text only: Claude sees the list of blocks found on the page, never the screenshot.
   */
  async pickSection(input: {
    url: string;
    siteName: string;
    hint: string;
    sections: { tag: string; heading: string; text: string; y: number; height: number }[];
  }): Promise<{ index: number; label: string }> {
    const msg = await this.anthropic.messages.create({
      model: this.model,
      max_tokens: 200,
      system: `You help COdesign PMs build a library of website design references.
You get the blocks found on one web page, top to bottom, with their position in pixels on a 1440px-wide page.
Pick the ONE block that is most valuable to show a client as a reference.
If "hint" is set, pick the block that best matches it. Otherwise prefer the most distinctive designed section,
usually the hero (first large block under the navigation) unless something else clearly stands out.
Never pick cookie banners, navigation bars or footers unless the hint asks for them.
Return ONLY JSON: {"index": <number>, "label": "<2-5 word section name, e.g. Immersive hero, Product listing grid>"}`,
      messages: [
        {
          role: 'user',
          content: JSON.stringify({
            url: input.url,
            site: input.siteName,
            hint: input.hint || null,
            blocks: input.sections.map((s, index) => ({ index, ...s })),
          }),
        },
      ],
    });
    const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    const raw = this.parse(text) as { index?: unknown; label?: unknown };
    const index = Number(raw.index);
    if (!Number.isInteger(index) || index < 0 || index >= input.sections.length) {
      throw new BadRequestException('Claude picked a block that does not exist');
    }
    const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 60) : '';
    return { index, label };
  }

  /**
   * One request with a JSON-schema response (structured outputs). Refusals fall back to
   * another model server-side (`fallbacks: "default"`), so a false-positive decline doesn't
   * fail a whole deck.
   */
  async json<T>(opts: {
    system: string;
    content: string | Anthropic.Beta.BetaContentBlockParam[];
    schema: Record<string, unknown>;
    effort?: 'low' | 'medium' | 'high';
    maxTokens?: number;
  }): Promise<T> {
    const msg = await this.anthropic.beta.messages
      .stream({
        model: this.model,
        max_tokens: opts.maxTokens ?? 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: opts.system,
        output_config: { effort: opts.effort ?? 'medium', format: { type: 'json_schema', schema: opts.schema } },
        messages: [{ role: 'user', content: opts.content }],
      })
      .finalMessage();
    if (msg.stop_reason === 'refusal') throw new BadRequestException('Claude declined this request');
    if (msg.stop_reason === 'max_tokens') throw new BadRequestException('Claude ran out of room for the answer');
    const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    try {
      return JSON.parse(text) as T;
    } catch {
      return this.parse(text) as T;
    }
  }

  /**
   * Free-text research, optionally with web search. Continues paused turns (long
   * server-side search runs) and returns the notes plus every page the searches found.
   */
  async research(opts: {
    system: string;
    content: string;
    maxSearches: number;
    effort?: 'low' | 'medium' | 'high';
  }): Promise<{ notes: string; sources: { title: string; url: string }[] }> {
    const tools: Anthropic.Beta.BetaToolUnion[] =
      opts.maxSearches > 0 ? [{ type: 'web_search_20260318', name: 'web_search', max_uses: opts.maxSearches }] : [];
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: opts.content }];
    const sources = new Map<string, string>();
    let notes = '';
    for (let turn = 0; turn < 6; turn++) {
      const msg = await this.anthropic.beta.messages
        .stream({
          model: this.model,
          max_tokens: 32000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: opts.system,
          output_config: { effort: opts.effort ?? 'medium' },
          tools,
          messages,
        })
        .finalMessage();
      if (msg.stop_reason === 'refusal') throw new BadRequestException('Claude declined this research request');
      for (const block of msg.content) {
        if (block.type === 'text') notes += block.text;
        // A search error arrives as an object instead of a list of results; skip it.
        if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
          for (const r of block.content) if (!sources.has(r.url)) sources.set(r.url, r.title || r.url);
        }
      }
      if (msg.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: msg.content });
    }
    return { notes: notes.trim(), sources: [...sources].map(([url, title]) => ({ url, title })) };
  }

  private parse(text: string): unknown {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end < start) throw new BadRequestException('Claude did not return JSON');
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      throw new BadRequestException('Claude returned invalid JSON');
    }
  }

  /** Accept only safe changes of the same element kind. */
  private validate(original: DeckElement, raw: unknown): DeckElement {
    if (!isElement(raw) || raw.kind !== original.kind) {
      throw new BadRequestException('Claude changed the element type');
    }
    const r = raw as unknown as Record<string, unknown>;
    const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
    switch (original.kind) {
      case 'text':
        return { ...original, value: str(r.value, original.value) };
      case 'button':
        return { ...original, label: str(r.label, original.label), href: str(r.href, original.href) };
      case 'icon':
        return (ICON_NAMES as readonly string[]).includes(r.name as string)
          ? { ...original, name: r.name as IconName }
          : original;
      case 'lineart':
        return (LINEART_NAMES as readonly string[]).includes(r.name as string)
          ? { ...original, name: r.name as (typeof LINEART_NAMES)[number] }
          : original;
      case 'image': {
        const frame =
          r.frame === 'none' || sceneOf(r.frame as string)
            ? (r.frame as typeof original.frame)
            : r.frame === 'phone' || r.frame === 'laptop'
              ? (`scene:${DEVICE_SCENES.find((d) => d.device === r.frame)!.id}` as typeof original.frame)
              : original.frame;
        const src = typeof r.src === 'string' && /^https?:\/\//.test(r.src) ? r.src : original.src;
        return {
          ...original,
          src,
          frame,
          alt: str(r.alt, original.alt),
          href: typeof r.href === 'string' ? r.href : original.href,
        };
      }
      case 'shape': {
        // Shapes: only the colors may change.
        const color = (v: unknown, fallback: string | undefined) =>
          typeof v === 'string' && /^(#[0-9a-f]{3,8}|accent|fg|)$/i.test(v) ? v : fallback;
        return {
          ...original,
          fill: color(r.fill, original.fill) ?? original.fill,
          stroke: color(r.stroke, original.stroke),
        };
      }
    }
  }
}
