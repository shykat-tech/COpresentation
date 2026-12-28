/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Runs inside a page with Mozilla's PDF.js: reads a PDF page's own drawing commands and tells texts, plain shapes and
 * pictures apart. What it can't name (drawings, gradients) is drawn again as a picture without the rest.
 * Must stay self-contained (page.evaluate).
 */
export function installPdf(opts: { base: string; width: number; height: number; scale: number }) {
  const w = window as any;
  if (w.__pdf) return;
  const VW = opts.width;
  const VH = opts.height;
  const lib = w.pdfjs;
  lib.GlobalWorkerOptions.workerSrc = `${opts.base}pdfjs/build/pdf.worker.min.mjs`;
  const O = lib.OPS as Record<string, number>;
  let doc: any;

  type M6 = number[];
  type Box = { l: number; t: number; r: number; b: number };
  const mul = (m: M6, n: M6): M6 => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const at = (m: M6, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const boxOf = (m: M6, q: ArrayLike<number>): Box => {
    const p = [at(m, q[0], q[1]), at(m, q[2], q[1]), at(m, q[0], q[3]), at(m, q[2], q[3])];
    return { l: Math.min(...p.map((x) => x[0])), t: Math.min(...p.map((x) => x[1])), r: Math.max(...p.map((x) => x[0])), b: Math.max(...p.map((x) => x[1])) };
  };
  const cross = (a: Box, b: Box): Box => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
  const none = (a: Box) => a.r - a.l < 0.05 || a.b - a.t < 0.05;
  const touch = (a: Box, b: Box, by = 0) => a.l < b.r + by && b.l < a.r + by && a.t < b.b + by && b.t < a.b + by;
  const join = (a: Box, b: Box): Box => ({ l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) });
  const holds = (a: Box, b: Box, by = 0.6) => a.l <= b.l + by && a.t <= b.t + by && a.r >= b.r - by && a.b >= b.b - by;
  const size = (a: Box) => Math.max(0, a.r - a.l) * Math.max(0, a.b - a.t);
  const r2 = (n: number) => Math.round(n * 100) / 100;

  async function open(file: string) {
    try {
      doc = await lib.getDocument({
        url: file,
        cMapUrl: `${opts.base}pdfjs/cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${opts.base}pdfjs/standard_fonts/`,
        wasmUrl: `${opts.base}pdfjs/wasm/`,
        iccUrl: `${opts.base}pdfjs/iccs/`,
        fontExtraProperties: true,
        isEvalSupported: false,
        verbosity: 0,
      }).promise;
      return { pages: doc.numPages as number };
    } catch (e: any) {
      return { error: String(e?.name ?? 'Error') };
    }
  }

  /** Texts, shapes and pictures of one page. */
  interface Glyph { u: string; a: number; b: number }
  interface Run { op: number; x: number; y: number; size: number; font: string; color: string | null; alpha: number; glyphs: Glyph[]; box: Box }
  interface Part { op: number; ops: number[]; box: Box; shape?: any; kind: 'shape' | 'image' | 'art' }

  function readOps(list: { fnArray: number[]; argsArray: any[] }, base: M6, fonts: (id: string) => any) {
    const runs: Run[] = [];
    const parts: Part[] = [];
    const dead = new Set<number>();
    interface S { m: M6; fill: string | null; stroke: string | null; lw: number; ca: number; CA: number; odd: boolean; safe: Box; mold: { shape: string; box: Box; radius?: number } | null; fx: boolean; clip: Box; dash: boolean; font: any; fontId: string; fs: number; tc: number; tw: number; th: number; tl: number; rise: number; mode: number }
    let s: S = { m: base, fill: '#000000', stroke: '#000000', lw: 1, ca: 1, CA: 1, odd: false, safe: { l: -1e6, t: -1e6, r: 1e6, b: 1e6 }, mold: null, fx: false, clip: { l: -1e6, t: -1e6, r: 1e6, b: 1e6 }, dash: false, font: null, fontId: '', fs: 1, tc: 0, tw: 0, th: 1, tl: 0, rise: 0, mode: 0 };
    const stack: S[] = [];
    let tm: M6 = [1, 0, 0, 1, 0, 0];
    let tlm: M6 = tm;
    let clipNext = false;
    let note: Box | null = null; // inside an annotation (stamp, form field)
    /** Cut by a clip that isn't a plain rectangle (in its round corners, or by any other form). */
    const isCut = (b: Box) => s.odd || !holds(s.safe, b);
    const push = () => stack.push({ ...s });
    const pop = () => (s = stack.pop() ?? s);
    const art = (op: number, box: Box) => {
      const b = cross(note ?? box, s.clip);
      if (!none(b)) parts.push({ op, ops: [op], box: b, kind: 'art' });
    };
    const hexOf = (a: any[]) => (typeof a?.[0] === 'string' && /^#[0-9a-f]{6}$/i.test(a[0]) ? a[0].toLowerCase() : null);
    const move = (x: number, y: number) => (tm = tlm = mul(tlm, [1, 0, 0, 1, x, y]));

    const show = (op: number, glyphs: any[]) => {
      const f = s.font;
      if (!Array.isArray(glyphs)) return;
      const wide = (f?.fontMatrix?.[0] ?? 0.001) as number;
      const full = mul(mul(s.m, tm), [s.fs * s.th, 0, 0, s.fs, 0, s.rise]);
      const px = Math.hypot(full[2], full[3]);
      const along = Math.hypot(full[0], full[1]);
      const angle = Math.atan2(full[1], full[0]);
      const upright = Math.abs(angle) < 0.006 && full[3] < 0;
      const out: Glyph[] = [];
      let x = 0; // in text space units / font size
      let strange = 0;
      let letters = 0;
      const [ox, oy] = at(full, 0, 0);
      for (const g of glyphs) {
        if (typeof g === 'number') {
          x -= g / 1000;
          continue;
        }
        if (!g) continue;
        const adv = (g.vmetric ? 0 : g.width ?? 0) * wide;
        const u = String(g.unicode ?? '').normalize(/[\ufb00-\ufb06]/.test(g.unicode ?? '') ? 'NFKC' : 'NFC');
        if (!u || /[\u0000-\u0008\u000b-\u001f\ue000-\uf8ff\ufffd]/.test(u)) strange++;
        else if (u.trim()) letters++;
        out.push({ u, a: ox + x * along, b: ox + (x + adv) * along });
        x += adv + (s.tc + (g.isSpace ? s.tw : 0)) / (s.fs || 1);
      }
      const end = at(full, x, 0);
      tm = mul(tm, [1, 0, 0, 1, x * s.fs * s.th, 0]);
      const up = [full[2], full[3]];
      const pts = [[ox, oy], end].flatMap(([a, b]) => [[a + up[0], b + up[1]], [a - up[0] * 0.3, b - up[1] * 0.3]]);
      const box = { l: Math.min(...pts.map((p) => p[0])), t: Math.min(...pts.map((p) => p[1])), r: Math.max(...pts.map((p) => p[0])), b: Math.max(...pts.map((p) => p[1])) };
      if (s.mode === 3 || s.ca < 0.02 || !out.length || none(cross(box, s.clip))) return;
      const plain = upright && s.mode === 0 && !s.fx && !note && !isCut({ l: Math.max(box.l, s.clip.l), r: Math.min(box.r, s.clip.r), t: oy - px * 0.7, b: oy }) && (!f?.isType3Font || /[a-z]{3}/i.test(f.name ?? '')) && !f?.vertical && strange <= letters * 0.1 && px > 2.5;
      if (!plain) {
        if (out.some((g) => g.u.trim())) art(op, box);
        return;
      }
      const seen = out.filter((g) => (g.a + g.b) / 2 >= s.clip.l - 1 && (g.a + g.b) / 2 <= s.clip.r + 1);
      if (!seen.length || oy - px * 0.35 < s.clip.t || oy - px * 0.35 > s.clip.b) return void dead.add(op);
      runs.push({ op, x: seen[0].a, y: oy, size: px, font: s.fontId, color: s.fill, alpha: s.ca, glyphs: seen, box });
    };

    /** Rectangles, rounded ones, circles and straight rules out of a path. */
    const shapesOf = (d: Float32Array, m: M6, stroked: boolean): { shape: string; box: Box; radius?: number }[] | null => {
      if (Math.abs(m[1]) + Math.abs(m[2]) > 1e-4 * (Math.abs(m[0]) + Math.abs(m[3])) && Math.abs(m[0]) + Math.abs(m[3]) > 1e-4 * (Math.abs(m[1]) + Math.abs(m[2]))) return null;
      const subs: { pts: [number, number][]; curves: [number, number][][]; n: number }[] = [];
      let c: (typeof subs)[0] | null = null;
      for (let i = 0; i < d.length; ) {
        const k = d[i++];
        if (k === 0) subs.push((c = { pts: [at(m, d[i], d[i + 1])], curves: [], n: 0 })), (i += 2);
        else if (!c) return null;
        else if (k === 1) c.pts.push(at(m, d[i], d[i + 1])), c.n++, (i += 2);
        else if (k === 2) {
          const p = [c.pts[c.pts.length - 1], at(m, d[i], d[i + 1]), at(m, d[i + 2], d[i + 3]), at(m, d[i + 4], d[i + 5])];
          c.curves.push(p);
          c.pts.push(p[3]);
          i += 6;
        } else if (k === 3) {
          const [q0, q1, q2] = [c.pts[c.pts.length - 1], at(m, d[i], d[i + 1]), at(m, d[i + 2], d[i + 3])];
          c.curves.push([q0, q1, q1, q2]);
          c.pts.push(q2);
          i += 4;
        } else if (k !== 4) return null;
      }
      const real = subs.filter((x) => x.pts.length > 1);
      if (!real.length || real.length > 40) return null;
      const out: { shape: string; box: Box; radius?: number }[] = [];
      for (const x of real) {
        const b = { l: Math.min(...x.pts.map((p) => p[0])), t: Math.min(...x.pts.map((p) => p[1])), r: Math.max(...x.pts.map((p) => p[0])), b: Math.max(...x.pts.map((p) => p[1])) };
        const [bw, bh] = [b.r - b.l, b.b - b.t];
        const e = Math.max(0.25, Math.min(bw, bh) * 0.01);
        const onEdge = (p: [number, number]) => Math.abs(p[0] - b.l) < e || Math.abs(p[0] - b.r) < e || Math.abs(p[1] - b.t) < e || Math.abs(p[1] - b.b) < e;
        if (!x.curves.length) {
          const corner = (p: [number, number]) => (Math.abs(p[0] - b.l) < e || Math.abs(p[0] - b.r) < e) && (Math.abs(p[1] - b.t) < e || Math.abs(p[1] - b.b) < e);
          const straight = bw < 0.3 || bh < 0.3;
          if (straight ? !stroked && Math.max(bw, bh) < 0.3 : !x.pts.every(corner) || x.pts.length < 4 || x.pts.length > 6) return null;
          if (stroked && !straight && x.pts.length === 4 && real.length === 1 && d[d.length - 1] !== 4) return null; // an open U
          out.push({ shape: 'rect', box: b });
          continue;
        }
        if (x.curves.length !== 4 && x.curves.length !== 8) return null;
        if (!x.pts.every(onEdge)) return null;
        if (x.curves.length === 8) return null;
        const radii = x.curves.map((q) => [Math.abs(q[3][0] - q[0][0]), Math.abs(q[3][1] - q[0][1])]);
        const [rx, ry] = radii[0];
        if (radii.some((q) => Math.abs(q[0] - rx) > e * 2 || Math.abs(q[1] - ry) > e * 2)) return null;
        if (rx * 2 > bw - e * 2 && ry * 2 > bh - e * 2) out.push({ shape: 'circle', box: b });
        else if (Math.abs(rx - ry) > Math.max(1, rx * 0.12)) return null;
        else out.push(rx * 2 >= Math.min(bw, bh) - e * 2 ? { shape: 'pill', box: b } : { shape: 'rect', box: b, radius: rx });
      }
      return out;
    };

    const path = (op: number, args: any[]) => {
      const [kind, data, mm] = args;
      const d = data?.[0] as Float32Array | undefined;
      const empty = !mm || !d?.length;
      if (clipNext) {
        clipNext = false;
        if (empty) s.clip = { l: 0, t: 0, r: 0, b: 0 };
        else {
          const b = boxOf(s.m, mm);
          const simple = shapesOf(d!, s.m, false);
          const one = simple?.length === 1 ? simple[0] : null;
          const before = s.clip;
          if (!one) s.odd = true;
          else if (one.shape !== 'rect' || one.radius) {
            // Round corners: what stays clear of them isn't cut.
            const inset = one.radius ? one.radius * 0.3 : Math.min(b.r - b.l, b.b - b.t) * 0.15;
            s.safe = cross(s.safe, { l: b.l + inset, t: b.t + inset, r: b.r - inset, b: b.b - inset });
            s.mold = !s.mold && holds(before, b) ? one : null;
          } else if (s.mold && !holds(b, s.mold.box)) s.mold = null;
          s.clip = cross(s.clip, b);
        }
      }
      if (kind === O.endPath || empty) return;
      const fills = [O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke].includes(kind);
      const strokes = [O.stroke, O.closeStroke, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke].includes(kind);
      const k = Math.sqrt(Math.abs(s.m[0] * s.m[3] - s.m[1] * s.m[2]));
      const lw = strokes ? Math.max(0.6, s.lw * k) : 0;
      const raw = boxOf(s.m, mm);
      const grown = { l: raw.l - lw / 2, t: raw.t - lw / 2, r: raw.r + lw / 2, b: raw.b + lw / 2 };
      const thin = { ...grown, r: Math.max(grown.r, grown.l + 0.6), b: Math.max(grown.b, grown.t + 0.6) };
      const box = cross(thin, s.clip);
      if (none(box) || (fills && !strokes && s.ca < 0.01)) return void (none(box) && dead.add(op));
      // A color poured into round corners or a circle is that shape.
      if (fills && !strokes && s.fill && s.mold && !s.odd && !s.fx && !note && holds(raw, s.mold.box)) {
        const { box: b, ...form } = s.mold;
        parts.push({ op, ops: [op], kind: 'shape', box: b, shape: { ...form, fill: s.fill, ...(s.ca < 0.98 ? { opacity: r2(s.ca) } : {}) } });
        return;
      }
      const list = isCut(box) || s.fx || note || (fills && !s.fill) || (strokes && !s.stroke) || (strokes && s.dash) ? null : shapesOf(d!, s.m, strokes);
      if (!list || (list.length > 1 && (strokes || list.some((a, i) => list.some((b, j) => i < j && touch(a.box, b.box, -0.5)))))) return art(op, thin);
      const made: Part[] = [];
      for (const q of list) {
        const line = strokes && !fills && (q.box.r - q.box.l < 0.3 || q.box.b - q.box.t < 0.3);
        const g = strokes ? { l: q.box.l - (line && q.box.b - q.box.t < 0.3 ? 0 : lw / 2), t: q.box.t - (line && q.box.r - q.box.l < 0.3 ? 0 : lw / 2), r: q.box.r + (line && q.box.b - q.box.t < 0.3 ? 0 : lw / 2), b: q.box.b + (line && q.box.r - q.box.l < 0.3 ? 0 : lw / 2) } : q.box;
        const cut = cross(g, s.clip);
        if (none({ ...cut, r: cut.r + 0.5, b: cut.b + 0.5 })) continue;
        const clipped = !holds(s.clip, g, 0.8);
        const square = q.shape === 'rect' && !q.radius && !(strokes && !line);
        if (clipped && !square) return art(op, thin);
        const alpha = fills ? s.ca : s.CA;
        made.push({
          op, ops: [op], kind: 'shape', box: square ? cut : g,
          shape: {
            shape: q.shape,
            fill: line ? s.stroke : fills ? s.fill : '',
            ...(strokes && !line ? { stroke: s.stroke, strokeW: r2(lw) } : {}),
            ...(q.radius ? { radius: r2(q.radius) } : {}),
            ...(alpha < 0.98 ? { opacity: r2(alpha) } : {}),
          },
        });
      }
      parts.push(...made);
    };

    const { fnArray, argsArray } = list;
    for (let i = 0; i < fnArray.length; i++) {
      const fn = fnArray[i];
      const a = argsArray[i];
      switch (fn) {
        case O.save: push(); break;
        case O.restore: pop(); break;
        case O.transform: s.m = mul(s.m, a); break;
        case O.setLineWidth: s.lw = a[0]; break;
        case O.setDash: s.dash = Array.isArray(a[0]) ? a[0].some((x: number) => x > 0) : !!a[0]?.length; break;
        case O.setGState:
          for (const [k, v] of a[0]) {
            if (k === 'ca') s.ca = v;
            else if (k === 'CA') s.CA = v;
            else if (k === 'LW') s.lw = v;
            else if (k === 'SMask') s.fx = !!v;
            else if (k === 'BM' && v !== 'source-over' && v !== 'Normal') s.fx = true;
            else if (k === 'Font') (s.fontId = v[0]), (s.fs = v[1]), (s.font = fonts(v[0]));
          }
          break;
        case O.setFillRGBColor: s.fill = hexOf(a); break;
        case O.setStrokeRGBColor: s.stroke = hexOf(a); break;
        case O.setFillGray: case O.setFillCMYKColor: case O.setFillColor: s.fill = hexOf(a) ?? s.fill; break;
        case O.setStrokeGray: case O.setStrokeCMYKColor: case O.setStrokeColor: s.stroke = hexOf(a) ?? s.stroke; break;
        case O.setFillColorN: s.fill = null; break;
        case O.setStrokeColorN: s.stroke = null; break;
        case O.setFillTransparent: s.fill = null; break;
        case O.setStrokeTransparent: s.stroke = null; break;
        case O.clip: case O.eoClip: clipNext = true; break;
        case O.constructPath: path(i, a); break;
        case O.beginText: tm = tlm = [1, 0, 0, 1, 0, 0]; break;
        case O.setCharSpacing: s.tc = a[0]; break;
        case O.setWordSpacing: s.tw = a[0]; break;
        case O.setHScale: s.th = a[0] / 100; break;
        case O.setLeading: s.tl = -a[0]; break;
        case O.setFont: (s.fontId = a[0]), (s.fs = a[1]), (s.font = fonts(a[0])); if (s.fs < 0) (s.fs = -s.fs), (tm = mul(tm, [-1, 0, 0, -1, 0, 0])); break;
        case O.setTextRenderingMode: s.mode = a[0]; break;
        case O.setTextRise: s.rise = a[0]; break;
        case O.moveText: move(a[0], a[1]); break;
        case O.setLeadingMoveText: s.tl = a[1]; move(a[0], a[1]); break;
        case O.setTextMatrix: { const m = (a.length === 1 ? Array.from(a[0]) : a) as M6; tm = tlm = m; break; }
        case O.nextLine: move(0, s.tl); break;
        case O.showText: case O.showSpacedText: show(i, a[0]); break;
        case O.nextLineShowText: move(0, s.tl); show(i, a[0]); break;
        case O.nextLineSetSpacingShowText: s.tw = a[0]; s.tc = a[1]; move(0, s.tl); show(i, a[2]); break;
        case O.paintFormXObjectBegin:
          push();
          if (a[0]) s.m = mul(s.m, Array.from(a[0]) as M6);
          if (a[1]) s.clip = cross(s.clip, boxOf(s.m, a[1]));
          break;
        case O.paintFormXObjectEnd: pop(); break;
        case O.beginGroup:
          push();
          if (a[0]?.matrix) s.m = mul(s.m, Array.from(a[0].matrix) as M6);
          if (a[0]?.bbox) s.clip = cross(s.clip, boxOf(s.m, a[0].bbox));
          if (a[0]?.smask || s.ca < 0.98) s.fx = true;
          break;
        case O.endGroup: pop(); break;
        case O.beginAnnotation:
          push();
          note = a[1] ? boxOf(s.m, a[1]) : { ...s.clip };
          break;
        case O.endAnnotation: pop(); note = null; break;
        case O.shadingFill: art(i, s.clip); break;
        case O.paintImageXObject: case O.paintInlineImageXObject: {
          const b = cross(boxOf(s.m, [0, 0, 1, 1]), s.clip);
          if (none(b)) dead.add(i);
          else parts.push({ op: i, ops: [i], box: b, kind: 'image' });
          break;
        }
        case O.paintImageMaskXObject: case O.paintSolidColorImageMask: art(i, boxOf(s.m, [0, 0, 1, 1])); break;
        case O.paintImageXObjectRepeat: case O.paintImageMaskXObjectRepeat: case O.paintImageMaskXObjectGroup: case O.paintInlineImageXObjectGroup: art(i, s.clip); break;
        default:
      }
    }
    return { runs, parts, dead };
  }

  /** Drawings made of many strokes become one part each; what is drawn between their strokes goes with them. */
  function gather(parts: Part[], page: Box): Part[] {
    let out = parts.map((p) => ({ ...p }));
    const merge = (a: Part, b: Part): Part => ({ op: Math.max(a.op, b.op), ops: [...a.ops, ...b.ops], box: join(a.box, b.box), kind: 'art' });
    const near = VW * 0.004;
    // Drawings that touch each other (backgrounds from edge to edge stay apart).
    const whole = (p: Part) => size(p.box) > size(page) * 0.6;
    const arts = out.filter((p) => p.kind === 'art' && !whole(p));
    const rest = out.filter((p) => p.kind !== 'art' || whole(p));
    const up = arts.map((_, i) => i);
    const find = (i: number): number => (up[i] === i ? i : (up[i] = find(up[i])));
    const order = arts.map((_, i) => i).sort((a, b) => arts[a].box.l - arts[b].box.l);
    for (let i = 0; i < order.length; i++)
      for (let j = i + 1; j < order.length && arts[order[j]].box.l < arts[order[i]].box.r + near; j++) if (touch(arts[order[i]].box, arts[order[j]].box, near)) up[find(order[i])] = find(order[j]);
    const sets = new Map<number, Part>();
    const members = new Map<Part, Part[]>();
    arts.forEach((a, i) => {
      const k = find(i);
      const was = sets.get(k);
      const now = was ? merge(was, a) : a;
      if (was) members.set(now, [...(members.get(was) ?? [was]), a]), members.delete(was);
      else members.set(now, [a]);
      sets.set(k, now);
    });
    out = [...rest, ...sets.values()];
    // A shape or picture between the strokes of a drawing (over one, under another) can't be lifted out of it.
    for (let again = true, turn = 0; again && turn < 6; turn++) {
      again = false;
      for (const c of out.filter((p) => p.kind === 'art' && p.ops.length > 1)) {
        const mine = members.get(c) ?? [c];
        const between = out.filter((p) => p !== c && touch(p.box, c.box, -0.5) && mine.some((m) => m.op < p.op && touch(m.box, p.box, -0.5)) && mine.some((m) => m.op > p.op && touch(m.box, p.box, -0.5)) && !whole(p));
        if (!between.length) continue;
        let now = c;
        for (const b of between) now = merge(now, b);
        members.set(now, [...mine, ...between.flatMap((b) => members.get(b) ?? [b])]);
        out = [...out.filter((p) => p !== c && !between.includes(p)), now];
        again = true;
        break;
      }
    }
    return out.sort((a, b) => a.op - b.op);
  }

  // ---------- words → lines → texts ----------
  interface Line { /** A list item's first line: a text of its own starts here. */ item?: boolean; /** A list item in a text of several. */ fresh?: boolean; /** Letter spacing, em. */ track: number; glyphs: { u: string; font: string; color: string | null; a: number; b: number }[]; l: number; r: number; y: number; size: number; font: string; alpha: number; text: string; order: number; fade?: boolean }
  /** Without the blanks around it, and in two where a row of spaces holds words apart ("For        Impact"). */
  function apart(l: Line): Line[] {
    const out: Line[] = [];
    let cur: Line | null = null;
    let step = 0;
    for (const [i, g] of l.glyphs.entries()) {
      if (!g.u.trim()) {
        cur?.glyphs.push(g);
        continue;
      }
      if (!cur || g.a - cur.r > l.size * 1.2 + step * 3) out.push((cur = { ...l, glyphs: [], l: g.a, r: g.b }));
      const p = l.glyphs[i - 1];
      if (p?.u.trim()) step = Math.max(0, g.a - p.b);
      cur.glyphs.push(g);
      cur.r = Math.max(cur.r, g.b);
    }
    for (const x of out) while (!x.glyphs[x.glyphs.length - 1].u.trim()) x.glyphs.pop();
    return out;
  }

  function linesOf(runs: Run[]): Line[] {
    const lines: Line[] = [];
    let cur: Line | null = null;
    for (const run of runs) {
      for (const g of run.glyphs) {
        const em = run.size;
        // Letters set far apart have wider gaps between their words too.
        const two = cur?.glyphs.slice(-2) ?? [];
        const step: number = two.length === 2 && two[0].u.trim() && two[1].u.trim() ? Math.max(0, two[1].a - two[0].b) : 0;
        const fits: boolean =
          !!cur && Math.abs(cur.y - run.y) < em * 0.12 && Math.abs(cur.size - em) < em * 0.08 && g.a - cur.r < em * 0.95 + step * 2 && g.a - cur.r > -em * 0.35 && Math.abs(cur.alpha - run.alpha) < 0.05;
        if (!fits) {
          if (!g.u.trim()) continue;
          cur = { glyphs: [], track: 0, l: g.a, r: g.a, y: run.y, size: em, font: run.font, alpha: run.alpha, text: '', order: run.op };
          lines.push(cur);
        }
        const c = cur!;
        c.glyphs.push({ u: g.u.trim() ? g.u : ' ', font: run.font, color: run.color, a: g.a, b: g.b });
        c.r = Math.max(c.r, g.b);
      }
    }
    // Pieces of one line written out of order (Word, InDesign) find each other again.
    const sorted = lines.flatMap(apart);
    for (let i = 0; i < sorted.length; i++)
      for (let j = 0; j < sorted.length; j++) {
        const [a, b] = [sorted[i], sorted[j]];
        if (i === j || !a || !b || Math.abs(a.y - b.y) > a.size * 0.12 || Math.abs(a.size - b.size) > a.size * 0.08 || Math.abs(a.alpha - b.alpha) > 0.05) continue;
        const gap = b.l - a.r;
        if (gap < -a.size * 0.2 || gap > a.size * 0.6) continue;
        a.glyphs.push(...b.glyphs);
        a.r = b.r;
        a.order = Math.min(a.order, b.order);
        sorted.splice(j, 1);
        if (j < i) i--;
        j = -1;
      }
    for (const l of sorted) {
      const gaps = l.glyphs.flatMap((g, i) => (i && g.u.trim() && l.glyphs[i - 1].u.trim() ? [(g.a - l.glyphs[i - 1].b) / l.size] : [])).sort((a, b) => a - b);
      const mid = gaps.length > 2 ? gaps[gaps.length >> 1] : 0;
      l.track = Math.abs(mid) < 0.012 ? 0 : Math.max(-0.1, Math.min(0.8, Math.round(mid * 1000) / 1000));
      l.glyphs = l.glyphs.flatMap((g, i) => {
        const p = l.glyphs[i - 1];
        if (!g.u.trim()) return p && !p.u.trim() ? [] : [g];
        return p?.u.trim() && (g.a - p.b) / l.size > Math.max(0, l.track) * 1.4 + 0.17 ? [{ ...g, u: ' ' }, g] : [g];
      });
      l.text = l.glyphs.map((g) => g.u).join('');
      const count = new Map<string, number>();
      for (const g of l.glyphs) if (g.u.trim()) count.set(g.font, (count.get(g.font) ?? 0) + 1);
      l.font = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? l.font;
    }
    // The same words drawn twice (a shadow, fake bold) are one text.
    return sorted.filter((l, i) => l.text.trim() && !sorted.some((o, j) => j > i && o.text === l.text && Math.abs(o.l - l.l) < l.size * 0.12 && Math.abs(o.y - l.y) < l.size * 0.12));
  }

  /** "• A long item" whose next lines start under the A: the bullet stands alone, the item is one text. */
  function hanging(lines: Line[], dots: Box[]): Line[] {
    const marks = lines.filter((l) => /^[•●○◦▪■–—·‣➔→✓✔]$/.test(l.text.trim()));
    // Bullets drawn as little shapes.
    const dotted = (l: Line) =>
      dots.some((d) => {
        const [bw, bh] = [d.r - d.l, d.b - d.t];
        return bw > l.size * 0.08 && bw < l.size * 0.8 && Math.abs(bw - bh) < l.size * 0.12 && l.l > d.l && l.l - d.r < l.size * 2.5 && (d.t + d.b) / 2 > l.y - l.size * 0.75 && (d.t + d.b) / 2 < l.y + l.size * 0.05;
      });
    for (const l of lines) if (dotted(l) || marks.some((m) => m !== l && Math.abs(m.y - l.y) < l.size * 0.4 && l.l > m.l && l.l - m.r < l.size * 2.5)) l.fresh = true;
    return lines.flatMap((l) => {
      const mark = BULLET.exec(l.text)?.[0].length;
      const x = mark ? l.glyphs[mark]?.a : undefined;
      if (!mark || x === undefined) return [l];
      const under = lines.some((n) => n !== l && n.y - l.y > l.size * 0.75 && n.y - l.y < l.size * 1.95 && Math.abs(n.l - x) < l.size * 0.3 && Math.abs(n.size - l.size) < l.size * 0.04);
      if (!under) return [l];
      const [a, b] = [l.glyphs.slice(0, mark - 1), l.glyphs.slice(mark)];
      const words = (g: Line['glyphs']) => g.map((q) => q.u).join('');
      return [
        { ...l, glyphs: a, text: words(a), r: Math.min(x - l.size * 0.15, l.l + l.size * 0.6 * a.length), item: true },
        { ...l, glyphs: b, text: words(b), l: x, item: true },
      ];
    });
  }

  const BULLET = /^(?:[•●○◦▪■–—·‣➔→✓✔]|\d{1,2}[.)]|[a-z][.)])\s/i;
  function blocksOf(lines: Line[], look: (font: string) => { family: string; weight: number; italic: boolean }, bars: Box[]) {
    const left = [...lines].sort((a, b) => a.y - b.y || a.l - b.l);
    const blocks: { lines: Line[]; align: 'left' | 'center' | 'right'; pitch: number }[] = [];
    const key = (l: Line) => {
      const k = look(l.font);
      return `${k.family}|${k.weight >= 600}`;
    };
    while (left.length) {
      const first = left.shift()!;
      const block = { lines: [first], align: 'left' as 'left' | 'center' | 'right', pitch: 0 };
      for (;;) {
        const last = block.lines[block.lines.length - 1];
        const em = first.size;
        const next = left.find((n) => {
          const pitch = n.y - last.y;
          if (n.item || pitch < em * 0.75 || pitch > em * 1.95) return false;
          if (block.pitch && Math.abs(pitch - block.pitch) > em * 0.09) return false;
          if (Math.abs(n.size - em) > em * 0.04 || key(n) !== key(first)) return false;
          if (Math.abs(n.alpha - first.alpha) > 0.05 || Math.abs(n.track - first.track) > 0.06) return false;
          // A rule or a card's edge between two lines keeps them apart.
          if (bars.some((b) => b.t > last.y + em * 0.05 && b.b < n.y - em * 0.4 && b.b - b.t < em && b.l < Math.min(last.r, n.r) && b.r > Math.max(last.l, n.l))) return false;
          const off = { left: Math.abs(n.l - last.l), right: Math.abs(n.r - last.r), center: Math.abs((n.l + n.r) / 2 - (last.l + last.r) / 2) };
          const e = em * 0.16;
          if (block.lines.length > 1) return off[block.align] < e;
          return off.left < e || off.center < e || off.right < e;
        });
        if (!next) break;
        if (block.lines.length === 1) {
          const e = em * 0.16;
          block.align = Math.abs(next.l - last.l) < e ? 'left' : Math.abs((next.l + next.r) / 2 - (last.l + last.r) / 2) < e ? 'center' : 'right';
          block.pitch = next.y - last.y;
        }
        block.lines.push(next);
        left.splice(left.indexOf(next), 1);
      }
      blocks.push(block);
    }
    return blocks;
  }

  // ---------- one page ----------
  const blank = (width: number, height: number) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width));
    c.height = Math.max(1, Math.round(height));
    return c;
  };
  const bytesOf = async (c: HTMLCanvasElement) => {
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/webp', 0.88));
    const b = new Uint8Array(await blob.arrayBuffer());
    let out = '';
    for (let i = 0; i < b.length; i += 32768) out += String.fromCharCode(...b.subarray(i, i + 32768));
    return btoa(out);
  };
  const toSmall = (c: HTMLCanvasElement, width: number, height: number) => {
    const o = blank(width, height);
    const x = o.getContext('2d', { willReadFrequently: true })!;
    x.imageSmoothingQuality = 'high';
    x.drawImage(c, 0, 0, o.width, o.height);
    return x.getImageData(0, 0, o.width, o.height).data;
  };
  const hexAt = (d: Uint8ClampedArray, i: number) => '#' + [d[i], d[i + 1], d[i + 2]].map((n) => n.toString(16).padStart(2, '0')).join('');

  async function read(n: number): Promise<{ pages: any[] }> {
    const page = await doc.getPage(n);
    const v0 = page.getViewport({ scale: 1 });
    const ratio = v0.width / v0.height;
    // Slides stay whole; upright pages (A4, long ones) become a few slides, cut where nothing is cut through.
    const count = ratio >= 0.9 ? 1 : Math.min(12, Math.max(2, Math.round(1.35 / ratio)));
    const k = count === 1 ? Math.min(VW / v0.width, VH / v0.height) : Math.min(VW / v0.width, VH / (v0.height * (1 / count + 0.06)));
    const view = page.getViewport({ scale: k });
    const [pw, ph] = [view.width, view.height];
    const whole = { l: 0, t: 0, r: pw, b: ph };

    const draw = async (area: Box, scale: number, keep: ((op: number) => boolean) | null, background: string, hook?: (l: any) => void) => {
      const c = blank((area.r - area.l) * scale, (area.b - area.t) * scale);
      const x = c.getContext('2d', { willReadFrequently: false })!;
      await page.render({
        canvas: null,
        canvasContext: x,
        viewport: page.getViewport({ scale: k * scale, offsetX: -area.l * scale, offsetY: -area.t * scale }),
        background,
        operationsFilter: (i: number, l: any) => {
          hook?.(l);
          return keep ? keep(i) : true;
        },
      }).promise;
      return c;
    };
    let list: any = null;
    const full = await draw(whole, 1, null, '#ffffff', (l) => (list = l));
    if (!list) return { pages: [{ surface: '#ffffff', items: [] }] };
    const fonts = (id: string) => (page.commonObjs.has(id) ? page.commonObjs.get(id) : null);
    const { runs, parts: raw, dead } = readOps(list, view.transform as M6, fonts);
    const paints = new Set<number>([...raw.flatMap((p) => p.ops), ...runs.map((r) => r.op), ...dead]);

    const looks = new Map<string, { family: string; weight: number; italic: boolean; unsure: boolean }>();
    const look = (id: string) => {
      if (!looks.has(id)) {
        const f = fonts(id) ?? {};
        const name = String(f.name ?? '').replace(/^[A-Z]{6}\+/, '');
        const named = ([[/thin|hairline/i, 100], [/extra-?light|ultra-?light/i, 200], [/light/i, 300], [/medium|\bmd\b/i, 500], [/semi-?bold|demi/i, 600], [/extra-?bold|ultra-?bold|heavy/i, 800], [/black/i, 900], [/bold/i, 700]] as [RegExp, number][]).find(([re]) => re.test(name));
        const family = name.replace(/[-,_ ]*(thin|hairline|extra-?light|ultra-?light|semi-?light|light|regular|roman|book|medium|semi-?bold|demi-?bold|demi|extra-?bold|ultra-?bold|bold|heavy|black|italic|oblique|\d{2,3}(?=roman|thin|light|bold|medium|black|[-_]|$))+/gi, '').replace(/(PS)?(MT|Std|Pro)?$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').trim();
        looks.set(id, {
          family: `"${family || 'Unknown'}"${f.isMonospace ? ', monospace' : f.isSerifFont ? ', serif' : ', sans-serif'}`,
          weight: named?.[1] ?? (f.black ? 900 : f.bold ? 700 : 400),
          italic: /italic|oblique/i.test(name) || !!f.italic,
          unsure: !named && !f.bold && !f.black,
        });
      }
      return looks.get(id)!;
    };

    // Texts nobody sees (under a picture, the scanner's own words) stay out.
    const words = new Set(runs.map((r) => r.op));
    const bare = await draw(whole, 1, (i) => !words.has(i), '#ffffff');
    const [fx, bx] = [full, bare].map((c) => c.getContext('2d')!);
    const seen = (b: Box) => {
      const [x, y] = [Math.max(0, Math.floor(b.l)), Math.max(0, Math.floor(b.t))];
      const [ww, hh] = [Math.min(full.width - x, Math.ceil(b.r - b.l) + 1), Math.min(full.height - y, Math.ceil(b.b - b.t) + 1)];
      if (ww < 1 || hh < 1) return null;
      const [p, q] = [fx, bx].map((c) => c.getImageData(x, y, ww, hh).data);
      let best = 0;
      let i0 = 0;
      const tint = [0, 0, 0, 0];
      for (let i = 0; i < p.length; i += 4) {
        const d = Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]);
        if (d > best) (best = d), (i0 = i);
        if (d > 90) (tint[0] += p[i]), (tint[1] += p[i + 1]), (tint[2] += p[i + 2]), tint[3]++;
      }
      return best < 14 ? null : { most: best, strongest: hexAt(p, i0), mean: tint[3] ? '#' + tint.slice(0, 3).map((t) => Math.round(t / tint[3]).toString(16).padStart(2, '0')).join('') : hexAt(p, i0) };
    };
    const lines = linesOf(runs).filter((l) => {
      const c = seen({ l: l.l, t: l.y - l.size, r: l.r, b: l.y + l.size * 0.25 });
      if (!c) return false;
      if (l.glyphs.some((g) => g.color === null)) {
        // Gradient letters: from their first color, fading out when their end is fainter; else their colors, averaged.
        const third = (l.r - l.l) / 3;
        const [a, b] = [seen({ l: l.l, t: l.y - l.size, r: l.l + third, b: l.y + l.size * 0.25 }), seen({ l: l.r - third / 2, t: l.y - l.size, r: l.r, b: l.y + l.size * 0.25 })];
        l.fade = !!a && (b?.most ?? 0) < a.most * 0.85;
        for (const g of l.glyphs) g.color ??= l.fade ? a!.strongest : c.mean;
      }
      return true;
    });

    const parts = gather(raw, whole);
    const links = ((await page.getAnnotations().catch(() => [])) as any[]).filter((a) => a.subtype === 'Link' && /^(https?:|mailto:|tel:)/i.test(a.url ?? '')).map((a) => ({ url: a.url as string, box: boxOf(view.transform as M6, a.rect) }));
    const linkOn = (b: Box) => links.find((x) => (b.l + b.r) / 2 >= x.box.l && (b.l + b.r) / 2 <= x.box.r && (b.t + b.b) / 2 >= x.box.t && (b.t + b.b) / 2 <= x.box.b && size(b) < size(x.box) * 6)?.url;

    // ---- the page color and what lies at its bottom ----
    let surface = '#ffffff';
    const ground: number[] = [];
    const items: Part[] = [];
    let bottom = true;
    for (const p of parts) {
      const covers = holds(p.box, whole, 2);
      if (bottom && covers && p.kind === 'shape' && !p.shape.opacity && !p.shape.stroke && p.shape.fill && p.shape.shape === 'rect') {
        surface = p.shape.fill;
        ground.length = 0;
      } else if (bottom && p.kind !== 'shape' && (covers || size(p.box) > size(whole) * 0.45)) ground.push(...p.ops);
      else {
        items.push(p);
        bottom = false;
      }
    }
    const pictures = items.filter((p) => p.kind !== 'shape');
    const only = (ops: Iterable<number>) => {
      const set = new Set(ops);
      return (i: number) => !paints.has(i) || set.has(i);
    };
    const noText = (i: number) => !words.has(i);

    // ---- cutting upright pages ----
    const solid = [...lines.map((l) => [l.y - l.size * 0.9, l.y + l.size * 0.25]), ...items.filter((p) => p.box.b - p.box.t < ph * 0.3).map((p) => [p.box.t, p.box.b])];
    const cuts = [0];
    for (let i = 1; i < count; i++) {
      const want = (ph / count) * i;
      const reach = Math.min((ph / count) * 0.06 + ph * 0.02, VH - ph / count);
      let best = want;
      let score = Infinity;
      for (let y = want - reach; y <= want + reach; y += 2) {
        const hit = solid.reduce((m, [a, b]) => (a < y && b > y ? m + 1 : m), 0) * 1000 + Math.abs(y - want);
        if (hit < score) (score = hit), (best = y);
      }
      cuts.push(best);
    }
    cuts.push(ph);

    const blocks = blocksOf(hanging(lines, parts.map((p) => p.box)), look, raw.filter((p) => p.kind === 'shape').map((p) => p.box));
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const text = (b: ReturnType<typeof blocksOf>[0], dx: number, dy: number) => {
      const first = b.lines[0];
      const all = b.lines.flatMap((l) => l.glyphs.filter((g) => g.u.trim()));
      const top = <T,>(list: T[]): T => {
        const m = new Map<T, number>();
        for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
        return [...m].sort((x, y) => y[1] - x[1])[0][0];
      };
      const color = top(all.map((g) => g.color ?? '#000000'));
      const main = look(top(all.map((g) => g.font)));
      const wide = Math.max(...b.lines.map((l) => l.r - l.l));
      const longest = b.lines.reduce((x, y) => (y.text.trim().length > x.text.trim().length ? y : x));
      let value = '';
      let rich = '';
      let marked = false;
      b.lines.forEach((l, i) => {
        if (i) {
          // A break the writer made, or only the end of the line?
          const before = b.lines[i - 1];
          const word = /^\S+/.exec(l.text)?.[0].length ?? 1;
          const room = wide - (before.r - before.l);
          const hard = l.fresh || BULLET.test(l.text) || room > (l.r - l.l) * (word / Math.max(1, l.text.length)) + l.size * 0.5 || (/[.:!?]$/.test(before.text) && room > l.size * 3);
          value += hard ? '\n' : ' ';
          rich += hard ? '<br>' : ' ';
        }
        let bit = '';
        let was: { color: string; look: ReturnType<typeof look> } | null = null;
        const flush = () => {
          if (!bit || !was) return;
          let h = esc(bit);
          if (was.color !== color) (h = `<span style="color:${was.color}">${h}</span>`), (marked = true);
          if (was.look.weight >= 600 && main.weight < 600) (h = `<b>${h}</b>`), (marked = true);
          if (was.look.italic && !main.italic) (h = `<i>${h}</i>`), (marked = true);
          rich += h;
          bit = '';
        };
        for (const g of l.glyphs) {
          const c = g.color ?? '#000000';
          const f = look(g.font);
          if (was && g.u.trim() && (was.color !== c || was.look.weight >= 600 !== f.weight >= 600 || was.look.italic !== f.italic)) flush(), (was = null);
          was ??= { color: c, look: f };
          bit += g.u;
          value += g.u;
        }
        flush();
      });
      const em = first.size;
      const lead = b.pitch ? b.pitch / em : 1.25;
      let l = Math.min(...b.lines.map((x) => x.l));
      const r = Math.max(...b.lines.map((x) => x.r));
      let align = b.align;
      // One line in the very middle of the page was most likely centered.
      if (b.lines.length === 1 && Math.abs((l + r) / 2 - pw / 2) < pw * 0.004 && l > pw * 0.08) align = 'center';
      const spare = em * (b.lines.length === 1 ? 0.4 : 0.06);
      l -= align === 'center' ? spare / 2 : align === 'right' ? spare : 0;
      const h = em * lead;
      const link = linkOn({ l, t: first.y - em, r, b: b.lines[b.lines.length - 1].y });
      return {
        kind: 'text', value, ...(marked ? { rich } : {}), lines: b.lines.map((x) => x.text.trim()), ink: r2(longest.r - longest.l), baseline: r2(first.y + dy),
        ...(main.unsure ? { unsure: true } : {}),
        style: { size: r2(em), color, weight: main.weight, family: main.family, leading: Math.round(lead * 1000) / 1000, ...(longest.track ? { tracking: longest.track } : {}), ...(first.fade ? { gradient: true } : {}), ...(main.italic ? { italic: true } : {}), ...(align !== 'left' ? { align } : {}) },
        box: { x: r2(l + dx), y: r2(first.y - h / 2 - em * 0.36 + dy), w: r2(r - l + (align === 'center' ? spare / 2 : spare)), h: r2(h * b.lines.length) },
        ...(first.alpha < 0.98 ? { opacity: r2(first.alpha) } : {}),
        ...(link ? { link } : {}),
      };
    };

    const out: any[] = [];
    for (let i = 0; i < count; i++) {
      const area = { l: 0, t: cuts[i], r: pw, b: cuts[i + 1] };
      const dx = (VW - pw) / 2;
      const dy = (VH - (area.b - area.t)) / 2 - area.t;
      const fills = Math.abs(pw - VW) < 3 && Math.abs(area.b - area.t - VH) < 3;
      const place = (b: Box) => ({ x: r2(b.l + dx), y: r2(b.t + dy), w: r2(b.r - b.l), h: r2(b.b - b.t) });
      const mine = blocks.filter((b) => {
        const y = (b.lines[0].y - b.lines[0].size + b.lines[b.lines.length - 1].y) / 2;
        return y >= area.t && y < area.b;
      });
      const texts = mine.map((b) => text(b, dx, dy));
      const wanted = await draw(area, 1, noText, '#ffffff');
      const flat = async () => {
        const small = toSmall(wanted, 160, 90);
        const mean = [0, 1, 2].map((c) => { let t = 0; for (let j = c; j < small.length; j += 4) t += small[j]; return Math.round(t / (small.length / 4)); });
        const c = '#' + mean.map((x) => x.toString(16).padStart(2, '0')).join('');
        const big = await bytesOf(await draw(area, opts.scale, noText, '#ffffff'));
        return fills ? { surface: c, back: big, items: texts, flat: true } : { surface: hexAt(small, 0), items: [{ kind: 'picture', alt: '', data: big, box: place(area) }, ...texts], flat: true };
      };
      if (pictures.length > 40) {
        out.push(await flat());
        continue;
      }
      const made: any[] = [];
      const sheet = blank(area.r - area.l, area.b - area.t);
      const g = sheet.getContext('2d', { willReadFrequently: true })!;
      g.fillStyle = surface;
      g.fillRect(0, 0, sheet.width, sheet.height);
      let back: string | undefined;
      if (ground.length) {
        const c = await draw(area, opts.scale, only(ground), surface);
        g.drawImage(c, 0, 0, sheet.width, sheet.height);
        const d = await bytesOf(c);
        if (fills) back = d;
        else made.push({ kind: 'picture', alt: '', data: d, box: place(area) });
      }
      for (const p of items) {
        const b = cross({ l: Math.floor(p.box.l - (p.kind === 'shape' ? 0 : 1)), t: Math.floor(p.box.t - (p.kind === 'shape' ? 0 : 1)), r: Math.ceil(p.box.r + 1), b: Math.ceil(p.box.b + 1) }, area);
        if (none(b) || (count > 1 && size(b) < size(p.box) * 0.03)) continue;
        const link = linkOn(p.box);
        if (p.kind === 'shape') {
          const q = cross(p.box, { l: -1e6, t: count > 1 ? area.t : -1e6, r: 1e6, b: count > 1 ? area.b : 1e6 });
          if (q.b <= q.t) continue;
          const { opacity, ...shape } = p.shape;
          made.push({ kind: 'shape', ...shape, box: place(q), ...(opacity !== undefined ? { opacity } : {}), ...(link ? { link } : {}) });
          g.globalAlpha = opacity ?? 1;
          g.beginPath();
          const rad = shape.shape === 'pill' ? Math.min(q.r - q.l, q.b - q.t) / 2 : (shape.radius ?? 0);
          if (shape.shape === 'circle') g.ellipse((q.l + q.r) / 2, (q.t + q.b) / 2 - area.t, (q.r - q.l) / 2, (q.b - q.t) / 2, 0, 0, 7);
          else g.roundRect(q.l, q.t - area.t, q.r - q.l, q.b - q.t, rad);
          if (shape.fill) (g.fillStyle = shape.fill), g.fill();
          if (shape.stroke) (g.strokeStyle = shape.stroke), (g.lineWidth = shape.strokeW), g.stroke();
          g.globalAlpha = 1;
          continue;
        }
        const c = await draw(b, opts.scale, only(p.ops), 'rgba(0,0,0,0)');
        const s = toSmall(c, Math.min(c.width, 400), Math.min(c.height, 400));
        let ink = false;
        for (let j = 3; j < s.length && !ink; j += 4) ink = s[j] > 6;
        if (!ink) continue;
        g.drawImage(c, b.l, b.t - area.t, b.r - b.l, b.b - b.t);
        made.push({ kind: 'picture', alt: '', data: await bytesOf(c), box: place(b), ...(link ? { link } : {}) });
      }
      // Put together again it must look like the page; else the page stays one picture behind its texts.
      const [a, b] = [wanted, sheet].map((c) => toSmall(c, 96, 54));
      let off = 0;
      for (let j = 0; j < a.length; j += 4) if (Math.max(Math.abs(a[j] - b[j]), Math.abs(a[j + 1] - b[j + 1]), Math.abs(a[j + 2] - b[j + 2])) > 22) off++;
      if (off / (96 * 54) > 0.04) out.push({ ...(await flat()), off: off / (96 * 54) });
      else out.push({ surface, ...(back ? { back } : {}), items: [...made, ...texts] });
    }
    page.cleanup();
    return { pages: out.filter((p) => count === 1 || p.items.length || p.back) };
  }

  w.__pdf = { open, read };
}
