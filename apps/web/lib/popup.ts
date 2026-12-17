/** Opens (or reuses) a named pop-up window, empty. Call from a click: browsers block pop-ups otherwise. */
export function openPopup(name: string, features = 'popup,width=1280,height=760'): Window | null {
  const w = window.open('', name, features);
  if (!w) return null;
  w.document.body.innerHTML = '';
  w.document.body.style.margin = '0';
  return w;
}

/** Copies this page's stylesheets (and fonts) into a pop-up, so React portals there look the same. */
export function copyStyles(win: Window): void {
  const doc = win.document;
  doc.head.querySelectorAll('[data-copied-style]').forEach((n) => n.remove());
  document.head.querySelectorAll('style, link[rel="stylesheet"]').forEach((n) => {
    const c = n.cloneNode(true) as HTMLElement;
    c.setAttribute('data-copied-style', '');
    doc.head.appendChild(c);
  });
}
