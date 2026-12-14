'use client';

import { Mail, MapPin, Phone } from 'lucide-react';
import type { Content, TextElement } from '@pm-deck/shared';
import { useSlide } from '../context';
import { Art, Btn, Ico, T } from '../elements';
import { Wordmark } from './intro';

export function Sitemap() {
  const { get } = useSlide();
  const cols = (get<Content[]>('columns') ?? []) as Content[];
  return (
    <div className="b-sitemap">
      <T p="title" as="h2" className="display" />
      <div className="tree stagger">
        <div className="tree-root">Home</div>
        <div className="tree-cols">
          {cols.map((c, i) => (
            <div key={i} className="tree-col">
              <T p={`columns.${i}.name`} as="h3" className="tree-node" />
              <ul>
                {((c.children as TextElement[]) ?? []).map((_, j) => (
                  <li key={j}>
                    <T p={`columns.${i}.children.${j}`} as="span" />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Workflow() {
  const { get } = useSlide();
  const phases = (get<Content[]>('phases') ?? []) as Content[];
  return (
    <div className="b-workflow">
      <T p="title" as="h2" className="display" />
      <div className="phases stagger">
        {phases.map((ph, i) => (
          <div key={i} className="phase">
            <div className="chevron">
              <span className="phase-num">{String(i + 1).padStart(2, '0')}</span>
              <T p={`phases.${i}.name`} as="h3" className="phase-name" />
            </div>
            <ol>
              {((ph.steps as TextElement[]) ?? []).map((_, j) => (
                <li key={j}>
                  <T p={`phases.${i}.steps.${j}`} as="span" />
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TechStack() {
  const { get } = useSlide();
  const items = (get<Content[]>('items') ?? []) as Content[];
  return (
    <div className="b-tech">
      <div className="stagger tech-copy">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
        <T p="intro" className="lead" />
      </div>
      <div className="tech-list stagger">
        {items.map((_, i) => (
          <div key={i} className="tech-item">
            <span className="tech-icon">
              <Ico p={`items.${i}.icon`} size={26} />
            </span>
            <div>
              <T p={`items.${i}.name`} as="h3" className="card-title" />
              <T p={`items.${i}.desc`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const num = (el: unknown) => {
  const v = Number(String((el as TextElement | undefined)?.value ?? '0').replace(/[^\d.]/g, ''));
  return Number.isFinite(v) ? v : 0;
};
const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 0 });

export function Budget() {
  const { get } = useSlide();
  const rows = (get<Content[]>('rows') ?? []) as Content[];
  const vat = Number(get<number>('vat') ?? 0);
  const currency = String(get<string>('currency') ?? 'BDT');
  const subtotal = rows.reduce((s, r) => s + num(r.cost), 0);
  const total = Math.round(subtotal * (1 + vat / 100));
  return (
    <div className="b-budget">
      <T p="title" as="h2" className="display" />
      <table className="budget">
        <thead>
          <tr>
            <th>Item</th>
            <th>Working days</th>
            <th>Total cost ({currency})</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((_, i) => (
            <tr key={i}>
              <td>
                <T p={`rows.${i}.item`} as="span" />
              </td>
              <td>
                <T p={`rows.${i}.days`} as="span" />
              </td>
              <td>
                <T p={`rows.${i}.cost`} as="span" />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Subtotal</td>
            <td>
              <T p="totalDays" as="span" />
            </td>
            <td>{subtotal ? fmt(subtotal) : 'To be confirmed'}</td>
          </tr>
          <tr className="total">
            <td>Total (with {vat}% VAT)</td>
            <td>–</td>
            <td>{subtotal ? fmt(total) : 'To be confirmed'}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function Terms() {
  const { get } = useSlide();
  const items = (get<TextElement[]>('items') ?? []) as TextElement[];
  return (
    <div className="b-terms">
      <T p="title" as="h2" className="display" />
      <ul className="terms">
        {items.map((_, i) => (
          <li key={i}>
            <T p={`items.${i}`} as="span" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Contact() {
  return (
    <div className="b-contact">
      <div className="stagger contact-copy">
        <T p="title" as="h2" className="contact-title" />
        <ul className="contact-list">
          <li>
            <Mail size={18} strokeWidth={1.4} />
            <T p="email" as="span" />
          </li>
          <li>
            <Phone size={18} strokeWidth={1.4} />
            <T p="phone" as="span" />
          </li>
          <li>
            <MapPin size={18} strokeWidth={1.4} />
            <T p="address" as="span" />
          </li>
        </ul>
        <Btn p="cta" />
      </div>
      <div className="contact-art">
        <Art p="art" />
      </div>
      <Wordmark className="cover-mark" />
    </div>
  );
}
