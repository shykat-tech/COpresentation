import { ContentNode, ICON_NAMES, isElement, LINEART_NAMES } from '@pm-deck/shared';

/**
 * Slide content is a tree of elements (text, image, icon…). To have Claude write a slide,
 * we show it a "fill view" of the template slide (text elements as plain strings, icons as
 * names, images and settings left out), ask for the same shape back via a JSON schema, and
 * merge the answer into the template. Claude can therefore only change words, icons and
 * list lengths, never layout, styling, images or anything outside the slide.
 */

export type View = string | boolean | View[] | { [key: string]: View };
type Schema = Record<string, unknown>;

export interface FillRules {
  /** Only these top-level keys are written (others keep the template). */
  only?: string[];
  /** Keys (at any depth) that are never shown to Claude and always keep the template. */
  skip?: string[];
}

/** The fill view and its JSON schema; undefined when nothing under `node` is writable. */
export function toView(node: ContentNode, rules: FillRules = {}, depth = 0): { view: View; schema: Schema } | undefined {
  if (isElement(node)) {
    switch (node.kind) {
      case 'text':
        return { view: node.value, schema: { type: 'string' } };
      case 'icon':
        return { view: node.name, schema: { type: 'string', enum: [...ICON_NAMES] } };
      case 'lineart':
        return { view: node.name, schema: { type: 'string', enum: [...LINEART_NAMES] } };
      case 'button':
        return {
          view: { label: node.label },
          schema: { type: 'object', properties: { label: { type: 'string' } }, required: ['label'], additionalProperties: false },
        };
      default:
        return undefined; // images keep the template
    }
  }
  if (Array.isArray(node)) {
    const items = node.map((n) => toView(n, rules, depth + 1)).filter((v): v is NonNullable<typeof v> => Boolean(v));
    if (!items.length) return undefined;
    return { view: items.map((i) => i.view), schema: { type: 'array', items: items[0].schema } };
  }
  if (typeof node === 'boolean') return { view: node, schema: { type: 'boolean' } };
  if (node && typeof node === 'object') {
    const properties: Record<string, Schema> = {};
    const view: Record<string, View> = {};
    for (const [key, child] of Object.entries(node)) {
      if (rules.skip?.includes(key)) continue;
      if (depth === 0 && rules.only && !rules.only.includes(key)) continue;
      const v = toView(child, rules, depth + 1);
      if (!v) continue;
      properties[key] = v.schema;
      view[key] = v.view;
    }
    const keys = Object.keys(properties);
    if (!keys.length) return undefined;
    return { view, schema: { type: 'object', properties, required: keys, additionalProperties: false } };
  }
  return undefined; // plain strings and numbers (tier, currency, VAT…) are settings
}

const MAX_LIST = 10;

/** Write Claude's answer into the template, accepting only values of the expected kind. */
export function mergeView(template: ContentNode, answer: unknown, rules: FillRules = {}, depth = 0): ContentNode {
  if (answer === undefined || answer === null) return template;
  if (isElement(template)) {
    switch (template.kind) {
      case 'text': {
        const value = typeof answer === 'string' ? answer.replace(/\*\*|__/g, '').trim() : '';
        return value ? { ...template, value } : template;
      }
      case 'icon':
        return (ICON_NAMES as readonly string[]).includes(answer as string)
          ? { ...template, name: answer as (typeof ICON_NAMES)[number] }
          : template;
      case 'lineart':
        return (LINEART_NAMES as readonly string[]).includes(answer as string)
          ? { ...template, name: answer as (typeof LINEART_NAMES)[number] }
          : template;
      case 'button': {
        const label = (answer as { label?: unknown }).label;
        return typeof label === 'string' && label.trim() ? { ...template, label: label.trim() } : template;
      }
      default:
        return template;
    }
  }
  if (Array.isArray(template)) {
    if (!Array.isArray(answer) || !answer.length || !template.length) return template;
    // Items beyond the template's length reuse its last item as the pattern.
    return answer
      .slice(0, Math.max(template.length * 2, MAX_LIST))
      .map((a, i) => mergeView(template[Math.min(i, template.length - 1)], a, rules, depth + 1));
  }
  if (typeof template === 'boolean') return typeof answer === 'boolean' ? answer : template;
  if (template && typeof template === 'object' && typeof answer === 'object' && !Array.isArray(answer)) {
    const out: Record<string, ContentNode> = {};
    for (const [key, child] of Object.entries(template)) {
      const writable = !rules.skip?.includes(key) && !(depth === 0 && rules.only && !rules.only.includes(key));
      out[key] = writable ? mergeView(child, (answer as Record<string, unknown>)[key], rules, depth + 1) : child;
    }
    return out;
  }
  return template;
}
