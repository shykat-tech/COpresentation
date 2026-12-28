import type { ThemePref } from '@/lib/theme';
import { SETTINGS, type SearchItem, type SettingPlace } from '../SettingsSearch';

/** What settings search (Ctrl+K) offers: every setting (editors only), then the editor's actions. */
export function editorSearchItems({
  canEdit,
  reveal,
  present,
  share,
  download,
  downloadPdf,
  history,
  regenerate,
  replaceDeck,
  addSlide,
  duplicateSlide,
  find,
  comments,
  keys,
  setTheme,
}: {
  canEdit: boolean;
  reveal: (place: SettingPlace) => void;
  present: (withPresenter?: boolean) => void;
  share: () => void;
  download: () => void;
  downloadPdf: () => void;
  history: () => void;
  /** Not for templates. */
  regenerate?: () => void;
  /** Not for templates. */
  replaceDeck?: () => void;
  addSlide: () => void;
  duplicateSlide: () => void;
  find: () => void;
  comments: () => void;
  keys: () => void;
  setTheme: (t: ThemePref) => void;
}): SearchItem[] {
  const settings = canEdit
    ? SETTINGS.map(
        (st): SearchItem => ({
          id: `set:${st.label}`,
          label: st.label,
          group: 'deck' in st.place ? 'Deck settings' : 'This slide',
          keywords: st.keywords,
          run: () => reveal(st.place),
        }),
      )
    : [];
  const actions: [label: string, run: () => void, keywords: string][] = [
    ['Present', () => present(), 'play show fullscreen'],
    ['Presenter view', () => present(true), 'notes timer'],
    ['Share a link', share, 'client send stats'],
    ['Download for the client (HTML)', download, 'export offline'],
    ['Download as PDF', downloadPdf, 'export print'],
    ...(canEdit
      ? ([
          ...(regenerate ? [['Generate again', regenerate, 'regenerate rewrite tone look redo']] : []),
          ...(replaceDeck ? [['Replace the deck with a file', replaceDeck, 'import upload new design html pdf zip claude swap whole']] : []),
          ['Version history', history, 'restore undo backup'],
          ['Add a slide', addSlide, 'new template'],
          ['Duplicate this slide', duplicateSlide, 'copy'],
        ] as [string, () => void, string][])
      : []),
    ['Find and replace', find, 'search text'],
    ['Comments', comments, 'review feedback'],
    ['Keyboard shortcuts', keys, 'keys help'],
    ['Light mode', () => setTheme('light'), 'theme appearance white'],
    ['Dark mode', () => setTheme('dark'), 'theme appearance black night'],
    ['Match system theme', () => setTheme('system'), 'theme appearance auto computer os light dark'],
  ];
  return [
    ...settings,
    ...actions.map(([label, run, keywords]): SearchItem => ({ id: `act:${label}`, label, group: 'Actions', keywords, run })),
  ];
}
