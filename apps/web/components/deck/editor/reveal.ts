/**
 * Scrolls a setting (`[data-setting]`, see settingId in controls.tsx) into view inside `root` (the deck drawer or
 * the inspector) and flashes it (`.is-found`). It may not be drawn yet (its panel just opened): tries for a few
 * frames. `focus` = put the keyboard on its control too (settings search), not when it follows a click.
 */
export function flashSetting(root: string, setting: string, focus: boolean) {
  let tries = 0;
  const find = () => {
    const el = document.querySelector(root)?.querySelector<HTMLElement>(`[data-setting="${setting}"]`);
    if (!el) {
      if (tries++ < 12) requestAnimationFrame(find);
      return;
    }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('is-found');
    void el.offsetWidth; // restart the flash
    el.classList.add('is-found');
    window.setTimeout(() => el.classList.remove('is-found'), 1600);
    if (focus) {
      const ctl = el.matches('input, select, button')
        ? el
        : (el.querySelector<HTMLElement>('input[type="range"], select, input:not([type="number"])') ??
          el.querySelector<HTMLElement>('button'));
      ctl?.focus({ preventScroll: true });
    }
  };
  requestAnimationFrame(find);
}

/** Typing in a field or a text on the slide: the editor's own keys stand back. */
export const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/**
 * Scrolls a section (`selector` inside `root`) to the top of its panel and flashes its heading: for sections taller
 * than the panel, where flashSetting's centring would land in the middle. Tries a few frames (the panel may open now).
 */
export function showSection(root: string, selector: string) {
  let tries = 0;
  const find = () => {
    const el = document.querySelector(root)?.querySelector<HTMLElement>(selector);
    if (!el) {
      if (tries++ < 12) requestAnimationFrame(find);
      return;
    }
    el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const head = el.querySelector<HTMLElement>('.psec-head') ?? el;
    head.classList.remove('is-found');
    void head.offsetWidth;
    head.classList.add('is-found');
    window.setTimeout(() => head.classList.remove('is-found'), 1600);
  };
  requestAnimationFrame(find);
}
