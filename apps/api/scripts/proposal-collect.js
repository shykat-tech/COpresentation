/* Runs inside the proposal's page (injected by import-proposals.mjs): reads one slide as positioned elements. */
window.__collect = (page, opts) => {
  const P = page.getBoundingClientRect();
  const W = P.width;
  const H = P.height;
  const px = (n) => (n / W) * 100; // px → % of the slide's width
  const r3 = (n) => Math.round(n * 1000) / 1000;
  const items = [];
  const INLINE = new Set(['SPAN', 'B', 'STRONG', 'EM', 'I', 'A', 'BR', 'SMALL', 'U']);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    g.clearRect(0, 0, 1, 1);
    g.fillStyle = '#000';
    g.fillStyle = c;
    g.fillRect(0, 0, 1, 1);
    const [r, gg, b, a] = g.getImageData(0, 0, 1, 1).data;
    return { r, g: gg, b, a: a / 255 };
  };
  const hex2 = (n) => Math.round(n).toString(16).padStart(2, '0');
  const flat = opts.flat ? rgba(opts.flat) : null;
  /** Hex; see-through colors are mixed with the page where the page is one flat color. */
  const color = (c) => {
    const v = rgba(c);
    if (v.a < 0.02) return '';
    if (v.a > 0.98) return `#${hex2(v.r)}${hex2(v.g)}${hex2(v.b)}`;
    if (flat) return `#${['r', 'g', 'b'].map((k) => hex2(v[k] * v.a + flat[k] * (1 - v.a))).join('')}`;
    return `#${hex2(v.r)}${hex2(v.g)}${hex2(v.b)}${hex2(v.a * 255)}`;
  };
  const fontId = (family) => {
    const f = family.split(',')[0].replace(/['"]/g, '').trim();
    return { Poppins: 'poppins', Archivo: 'archivo', 'Inter Tight': 'inter-tight', Outfit: 'outfit', 'DM Sans': 'dm-sans' }[f] || 'body';
  };
  const opacityOf = (el) => {
    let o = 1;
    for (let n = el; n && n !== page; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return o;
  };
  const delayOf = (el) => {
    const n = el.closest('.rv,[style*="wyg"]');
    if (!n) return null;
    if (n.classList.contains('d1')) return 0.15;
    if (n.classList.contains('d2')) return 0.3;
    if (n.classList.contains('d3')) return 0.5;
    const m = /wyg [^;]*\)\s*([\d.]+)s/.exec(n.getAttribute('style') || '');
    return m ? Number(m[1]) : 0;
  };
  const meta = (el) => {
    const d = delayOf(el);
    const out = {};
    if (d !== null) out.anim = { kind: 'rise', ...(d ? { delay: d } : {}), duration: opts.rise || 1 };
    const a = el.closest('a[href]');
    if (a) out.link = a.href;
    return out;
  };
  const box = (r, h) => ({
    x: r3(((r.left - P.left) / W) * 100),
    y: r3(((r.top - P.top) / H) * 100),
    w: r3((r.width / W) * 100),
    ...(h ? { h: r3((r.height / H) * 100) } : {}),
  });
  const shape = (el, r, props, kind = 'rect') => {
    const o = opacityOf(el);
    items.push({ kind: 'shape', shape: kind, ...props, box: { ...box(r, true), ...(o < 0.98 ? { opacity: r3(o) } : {}) }, ...meta(el) });
  };
  const text = (el) => {
    const cs = getComputedStyle(el);
    // The first text's own look (texts sit in a colored span).
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) if (walker.currentNode.textContent.trim()) nodes.push(walker.currentNode);
    if (!nodes.length) return;
    const looks = nodes.map((n) => getComputedStyle(n.parentElement));
    const lead = looks.reduce((a, b, i) => (nodes[i].textContent.trim().length > nodes[looks.indexOf(a)].textContent.trim().length ? b : a), looks[0]);
    const size = parseFloat(lead.fontSize);
    const main = color(lead.color);
    const weight = Number(lead.fontWeight);
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let value = '';
    let rich = '';
    let formatted = false;
    const read = (node) => {
      for (const n of node.childNodes) {
        if (n.nodeType === 3) {
          const t = n.textContent.replace(/[\n\r\t ]+/g, ' ');
          const st = getComputedStyle(n.parentElement);
          let html = esc(t);
          if (t.trim()) {
            if (color(st.color) !== main) (html = `<span style="color:${color(st.color)}">${html}</span>`), (formatted = true);
            if (Number(st.fontWeight) >= 600 && weight < 600) (html = `<b>${html}</b>`), (formatted = true);
          }
          value += t;
          rich += html;
        } else if (n.nodeName === 'BR') (value += '\n'), (rich += '<br>');
        else if (n.nodeType === 1 && n.nodeName !== 'svg' && getComputedStyle(n).display !== 'none') {
          // Parts of a flex row (label, arrow) keep their gap.
          if (value && node === el && cs.display.includes('flex')) (value += '\u00a0'), (rich += '\u00a0');
          read(n);
        }
      }
    };
    read(el);
    value = value.replace(/ *\n */g, '\n').trim();
    if (!value) return;
    const pad = (k) => parseFloat(cs[k]) || 0;
    const er = el.getBoundingClientRect();
    const r = {
      left: er.left + pad('paddingLeft') + pad('borderLeftWidth'),
      top: er.top + pad('paddingTop') + pad('borderTopWidth'),
      width: er.width - pad('paddingLeft') - pad('paddingRight') - pad('borderLeftWidth') - pad('borderRightWidth'),
    };
    const range = document.createRange();
    if (el.querySelector('svg')) range.selectNode(nodes[0]);
    else range.selectNodeContents(el);
    const rr = range.getBoundingClientRect();
    if (el.tagName === 'SPAN' || el.tagName === 'A' || cs.display.includes('flex')) Object.assign(r, { left: rr.left, top: rr.top, width: rr.width });
    // A one-line text gets room so it never wraps because of a rounding pixel.
    const oneLine = rr.height < size * 1.9;
    const spare = size * 0.4;
    if (oneLine && r.width < rr.width + spare) {
      const grow = rr.width + spare - r.width;
      r.width += grow;
      if (cs.textAlign === 'center') r.left -= grow / 2;
      else if (cs.textAlign === 'right') r.left -= grow;
    }
    let leading = parseFloat(lead.lineHeight) / size;
    if (!Number.isFinite(leading)) leading = (cs.display.includes('flex') || el.tagName === 'SPAN' ? rr.height : er.height - pad('paddingTop') - pad('paddingBottom')) / size / Math.max(1, new Set([...range.getClientRects()].map((q) => Math.round(q.top / (size * 0.7)))).size);
    const track = parseFloat(lead.letterSpacing) / size || 0;
    const o = opacityOf(nodes[0].parentElement);
    const stretch = parseFloat(lead.fontStretch);
    const upper = lead.textTransform === 'uppercase';
    const big = size / W;
    const role = opts.role?.(el, { size, big, track, value }) || (big >= 0.03 ? 'title' : track > 0.1 && value.length < 60 ? 'eyebrow' : big >= 0.018 ? 'subtitle' : 'body');
    const align = cs.textAlign === 'center' || cs.textAlign === 'right' ? cs.textAlign : undefined;
    items.push({
      kind: 'text',
      role,
      value,
      ...(formatted ? { rich: rich.trim() } : {}),
      style: {
        size: r3(px(size)),
        color: main,
        weight,
        font: fontId(lead.fontFamily),
        leading: r3(leading),
        ...(track ? { tracking: r3(track) } : {}),
        ...(stretch && stretch !== 100 ? { stretch } : {}),
        ...(lead.fontStyle === 'italic' ? { italic: true } : {}),
        ...(upper ? { upper: true } : {}),
        ...(align ? { align } : {}),
      },
      box: { ...box(r), ...(o < 0.98 ? { opacity: r3(o) } : {}) },
      ...meta(el),
    });
  };
  const table = (el) => {
    const rows = [...el.rows];
    const cell = (c) => c.innerHTML.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
    const look = (tr) => {
      const c = tr.cells[0];
      const st = getComputedStyle(c);
      return { fill: color(st.backgroundColor), color: color(st.color), weight: Number(st.fontWeight), h: r3(px(tr.getBoundingClientRect().height)) };
    };
    const first = getComputedStyle(rows[0].cells[0]);
    const mid = getComputedStyle((rows[1] ?? rows[0]).cells[0]);
    const tw = el.getBoundingClientRect().width;
    const cellRange = document.createRange();
    cellRange.selectNodeContents((rows[1] ?? rows[0]).cells[0]);
    const lh = parseFloat(mid.lineHeight) || [...cellRange.getClientRects()][0].height;
    const looks = rows.map(look);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    // Body rows repeat; the closing rows (totals) are the ones that break the pattern.
    const pattern = [looks[1], looks[2]].filter(Boolean);
    let end = rows.length;
    for (let i = 1; i < rows.length; i++) if (!same(looks[i], pattern[(i - 1) % 2])) { end = i; break; }
    items.push({
      kind: 'table',
      rows: rows.map((r) => [...r.cells].map(cell)),
      header: rows[0].cells[0].tagName === 'TH',
      design: {
        size: r3(px(parseFloat(mid.fontSize))),
        cols: [...rows[0].cells].map((c) => r3((c.getBoundingClientRect().width / tw) * 100)),
        aligns: [...(rows[1] ?? rows[0]).cells].map((c) => (['center', 'right'].includes(getComputedStyle(c).textAlign) ? getComputedStyle(c).textAlign : 'left')),
        pad: [r3(px(parseFloat(mid.paddingTop))), r3(px(parseFloat(mid.paddingLeft)))],
        leading: r3(lh / parseFloat(mid.fontSize)),
        ...(mid.verticalAlign === 'top' ? { top: true } : {}),
        border: color(first.borderLeftColor),
        line: color(first.borderBottomColor),
        head: looks[0],
        rows: pattern,
        ...(end < rows.length ? { foot: looks.slice(end) } : {}),
      },
      box: box(el.getBoundingClientRect(), true),
      ...meta(el),
    });
  };
  const visit = (el) => {
    if (opts.skip?.some((s) => el.matches(s))) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || el.tagName === 'TEMPLATE' || el.tagName === 'SCRIPT') return;
    const r = el.getBoundingClientRect();
    if (el.tagName === 'IMG') {
      if (r.width >= W - 1) items.push({ kind: 'bg', key: el.dataset.k, opacity: Number(cs.opacity) });
      else items.push({ kind: 'image', key: el.dataset.k, alt: el.alt, box: box(r), ratio: r.width / r.height });
      return;
    }
    if (el.tagName === 'svg') {
      const clone = el.cloneNode(true);
      items.push({ kind: 'svg', html: clone.outerHTML, color: color(cs.color), alt: el.getAttribute('aria-label') || '', box: box(r), ...meta(el) });
      return;
    }
    if (el.tagName === 'TABLE') return table(el);
    // The element's own box: fill, border or a single rule.
    const bw = ['Top', 'Right', 'Bottom', 'Left'].map((k) => (cs[`border${k}Style`] === 'none' ? 0 : parseFloat(cs[`border${k}Width`]) || 0));
    const bc = ['Top', 'Right', 'Bottom', 'Left'].map((k) => color(cs[`border${k}Color`]));
    const fill = color(cs.backgroundColor);
    const all = bw.every((b) => b > 0);
    if (el !== page && (fill || all) && r.width > 0 && r.height > 0) {
      const rad = parseFloat(cs.borderTopLeftRadius) || 0;
      const pill = rad >= r.height / 2 - 1;
      const line = r.height <= 2 || r.width <= 2;
      shape(el, r, { fill, ...(all ? { stroke: bc[0], strokeW: r3((bw[0] / W) * 1280) } : {}), ...(rad && !pill && !line ? { radius: r3(px(rad)) } : {}) }, pill && !line ? 'pill' : 'rect');
    } else if (el !== page) {
      if (bw[0] && bc[0]) shape(el, { left: r.left, top: r.top, width: r.width, height: bw[0] }, { fill: bc[0] });
      if (bw[2] && bc[2]) shape(el, { left: r.left, top: r.bottom - bw[2], width: r.width, height: bw[2] }, { fill: bc[2] });
      if (bw[3] && bc[3]) shape(el, { left: r.left, top: r.top, width: bw[3], height: r.height }, { fill: bc[3] });
      if (bw[1] && bc[1]) shape(el, { left: r.right - bw[1], top: r.top, width: bw[1], height: r.height }, { fill: bc[1] });
    }
    const kids = [...el.children];
    // A text: only inline parts inside (none of them a box of its own), or an icon and a label.
    const boxed = (k) => /flex|block|grid/.test(getComputedStyle(k).display) && k.tagName !== 'BR' && !cs.display.includes('flex');
    const words = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const leaf = el.textContent.trim() && kids.every((k) => (INLINE.has(k.tagName) && (!boxed(k) || k.className === '')) || (k.tagName === 'svg' && words)) && !kids.some((k) => k.tagName === 'A' && k.classList.length);
    if (leaf) kids.filter((k) => k.tagName === 'svg').forEach(visit);
    if (el.tagName === 'LI' && cs.listStyleType === 'disc' && cs.display === 'list-item') {
      // The bullet: a dot where the browser draws it.
      const size = parseFloat(getComputedStyle(el.querySelector('span') || el).fontSize);
      const lh = parseFloat(cs.lineHeight) || size * 1.5;
      const d = size * 0.35;
      shape(el, { left: r.left - size, top: r.top + lh / 2 - d / 2, width: d, height: d }, { fill: color(getComputedStyle(el, '::marker').color) }, 'circle');
    }
    if (leaf) return text(el);
    kids.forEach(visit);
  };
  (opts.roots ? opts.roots.flatMap((s) => [...page.querySelectorAll(s)]) : [page]).forEach(visit);
  return items;
};
