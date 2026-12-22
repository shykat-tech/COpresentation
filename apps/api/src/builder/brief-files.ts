/**
 * Files from the client (wizard → Brief): filled-in forms, RFPs, requirement sheets. Turns one upload into what
 * Claude can read: a PDF or a picture as itself, Word / Excel / PowerPoint / OpenDocument files as their text
 * (unzipped here, so nothing is converted by an outside service), plain text as it is.
 */
import { BadRequestException } from '@nestjs/common';
import { unzipSync, strFromU8 } from 'fflate';
import sharp from 'sharp';
import type Anthropic from '@anthropic-ai/sdk';

export type BriefSource =
  | { kind: 'pdf'; block: Anthropic.Beta.BetaContentBlockParam }
  | { kind: 'image'; block: Anthropic.Beta.BetaContentBlockParam }
  | { kind: 'word' | 'sheet' | 'slides' | 'text'; text: string };

const TEXT_MAX = 150_000;

const ext = (name: string) => (name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '');

export async function briefSource(buf: Buffer, name: string): Promise<BriefSource> {
  const e = ext(name);
  const head = buf.subarray(0, 8);
  if (e === 'pdf' || head.subarray(0, 5).toString() === '%PDF-') {
    return {
      kind: 'pdf',
      block: { type: 'document', title: name, source: { type: 'base64', media_type: 'application/pdf', data: buf.toString('base64') } },
    };
  }
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'heic'].includes(e)) {
    // Phone photos of a paper form can be huge: one readable JPEG, long side ≤ 2000 px.
    const jpeg = await sharp(buf, { failOn: 'none' })
      .rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer()
      .catch(() => {
        throw new BadRequestException(`Couldn't open ${name} as a picture`);
      });
    return { kind: 'image', block: { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') } } };
  }
  if (['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].includes(e)) {
    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(new Uint8Array(buf), {
        filter: (f) => /^(word\/(document|header\d*|footer\d*)\.xml|xl\/(sharedStrings|workbook)\.xml|xl\/worksheets\/sheet\d+\.xml|ppt\/slides\/slide\d+\.xml|content\.xml)$/.test(f.name),
      });
    } catch {
      throw new BadRequestException(`${name} looks damaged: it couldn't be opened`);
    }
    const text = e === 'docx' ? docxText(files) : e === 'xlsx' ? xlsxText(files) : e === 'pptx' ? pptxText(files) : odfText(files);
    if (!text.trim()) throw new BadRequestException(`${name} has no text in it`);
    return { kind: e === 'docx' || e === 'odt' ? 'word' : e === 'pptx' || e === 'odp' ? 'slides' : 'sheet', text: text.slice(0, TEXT_MAX) };
  }
  if (['doc', 'xls', 'ppt'].includes(e)) {
    throw new BadRequestException(`${name} is an old Office file: save it as .${e}x (or PDF) and add it again`);
  }
  // Anything else: text, if it is text.
  const text = buf.toString('utf8');
  if (text.includes('\u0000') || /\uFFFD{3,}/.test(text.slice(0, 4000))) {
    throw new BadRequestException(`${name}: this kind of file can't be read. Use PDF, Word, Excel, PowerPoint, text or a picture.`);
  }
  const plain = ['html', 'htm', 'rtf'].includes(e) ? stripMarkup(text) : text;
  if (!plain.trim()) throw new BadRequestException(`${name} is empty`);
  return { kind: 'text', text: plain.slice(0, TEXT_MAX) };
}

// ---------- office files ----------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, k: string) => {
    if (k[0] === '#') {
      const n = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : Number(k.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[k.toLowerCase()] ?? m;
  });
}
const tidy = (s: string) =>
  s
    .replace(/[ \t]*\|[ \t]*\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

function docxXml(xml: string): string {
  return decode(
    xml
      // A table cell's paragraphs stay on one line; cells are split by " | ", rows by a line break.
      .replace(/<w:tc\b[\s\S]*?<\/w:tc>/g, (m) => m.replace(/<\/w:p>/g, ' '))
      // Form check boxes: newer content controls and older form fields.
      .replace(/<w14:checked w14:val="(1|true)"\s*\/>/g, '[x] ')
      .replace(/<w14:checked w14:val="(0|false)"\s*\/>/g, '[ ] ')
      .replace(/<w:checkBox>[\s\S]*?<\/w:checkBox>/g, (m) => {
        const set = m.match(/<w:checked(?: w:val="(\w+)")?\s*\/>/);
        const on = set ? set[1] !== '0' && set[1] !== 'false' : /<w:default w:val="(1|true)"\s*\/>/.test(m);
        return on ? '[x] ' : '[ ] ';
      })
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<w:br[^>]*\/>/g, '\n')
      .replace(/<\/w:tc>/g, ' | ')
      .replace(/<\/w:p>|<\/w:tr>/g, '\n')
      // Deleted text in tracked changes isn't what the client said.
      .replace(/<w:del\b[\s\S]*?<\/w:del>/g, '')
      .replace(/<[^>]+>/g, ''),
  );
}

function docxText(files: Record<string, Uint8Array>): string {
  const order = Object.keys(files).sort((a, b) => rank(a) - rank(b));
  return tidy(order.map((f) => docxXml(strFromU8(files[f]))).join('\n'));
  function rank(f: string) {
    return f.includes('header') ? 0 : f.includes('document') ? 1 : 2;
  }
}

function xlsxText(files: Record<string, Uint8Array>): string {
  const shared: string[] = [];
  const ss = files['xl/sharedStrings.xml'];
  if (ss) {
    for (const si of strFromU8(ss).match(/<si>[\s\S]*?<\/si>/g) ?? []) {
      shared.push(decode((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join('')));
    }
  }
  const names = [...strFromU8(files['xl/workbook.xml'] ?? new Uint8Array()).matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => decode(m[1]));
  const sheets = Object.keys(files)
    .filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  return tidy(
    sheets
      .map((f, i) => {
        const rows = (strFromU8(files[f]).match(/<row[\s\S]*?<\/row>/g) ?? [])
          .map((row) =>
            (row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) ?? [])
              .map((c) => {
                const type = c.match(/\bt="(\w+)"/)?.[1];
                if (type === 'inlineStr') return decode((c.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? '').replace(/<[^>]+>/g, ''));
                const v = c.match(/<v>([\s\S]*?)<\/v>/)?.[1];
                if (v == null) return '';
                return type === 's' ? (shared[Number(v)] ?? '') : decode(v);
              })
              .filter((x) => x.trim())
              .join(' | '),
          )
          .filter(Boolean);
        return rows.length ? `## Sheet: ${names[i] ?? i + 1}\n${rows.join('\n')}` : '';
      })
      .filter(Boolean)
      .join('\n\n'),
  );
}

function pptxText(files: Record<string, Uint8Array>): string {
  const slides = Object.keys(files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  return tidy(
    slides
      .map((f, i) => {
        const xml = strFromU8(files[f]);
        const text = decode(xml.replace(/<\/a:p>/g, '\n').replace(/<a:br\/>/g, '\n').replace(/<[^>]+>/g, ''));
        return text.trim() ? `## Slide ${i + 1}\n${text}` : '';
      })
      .filter(Boolean)
      .join('\n\n'),
  );
}

function odfText(files: Record<string, Uint8Array>): string {
  const xml = files['content.xml'] ? strFromU8(files['content.xml']) : '';
  return tidy(
    decode(
      xml
        .replace(/<text:tab\/>/g, '\t')
        .replace(/<text:line-break\/>/g, '\n')
        .replace(/<\/table:table-cell>/g, ' | ')
        .replace(/<\/text:p>|<\/text:h>|<\/table:table-row>/g, '\n')
        .replace(/<[^>]+>/g, ''),
    ),
  );
}

function stripMarkup(s: string): string {
  if (s.startsWith('{\\rtf')) {
    return tidy(s.replace(/\\par[d]?/g, '\n').replace(/\{\\\*[^{}]*\}|\\[a-z]+-?\d* ?|[{}]/gi, ''));
  }
  return tidy(
    decode(
      s
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
        .replace(/<\/(p|div|tr|li|h\d)>|<br\s*\/?>/gi, '\n')
        .replace(/<\/t[dh]>/gi, ' | ')
        .replace(/<[^>]+>/g, ''),
    ),
  );
}
