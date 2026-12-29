'use client';

import Link from 'next/link';
import { Fragment, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ChartNoAxesColumn,
  Download,
  FileUp,
  FileText,
  History,
  Keyboard,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Play,
  Presentation,
  RefreshCw,
  Replace,
  Search,
  Share2,
} from 'lucide-react';
import type { Deck, DeckReview, PresenceUser } from '@pm-deck/shared';
import { ThemeSwitch } from '@/components/app/ThemeToggle';
import { cls } from '../elements';
import { PresenceAvatars, ReviewControl } from '../Collab';
import { DeckTitle } from './DeckTitle';

/**
 * The editor's one bar, across the whole window: back, title (rename in place), save state, review, people here ·
 * the canvas tools in the middle (`toolSlot`: EditBar puts Insert, layers, rulers, undo / redo there) · search,
 * comments, "⋯" (everything used now and then: generate again, replace the deck, history, downloads, presenter view, find, shortcuts,
 * appearance), Views (who read it), Share and Present. The right panel has its own toggle.
 */
export function TopBar({
  deck,
  canEdit,
  saveState,
  peers,
  me,
  onGoTo,
  onRename,
  onReview,
  onSearch,
  exporting,
  onDownload,
  onDownloadPdf,
  onHistory,
  commentsOn,
  openComments,
  onToggleComments,
  onPresent,
  onFind,
  onKeys,
  onShare,
  onRegenerate,
  onReplaceDeck,
  toolSlot,
}: {
  deck: Deck;
  canEdit: boolean;
  saveState: ReactNode;
  peers: PresenceUser[];
  me: { id: string; name: string };
  onGoTo: (id: string) => void;
  onRename: (title: string) => void;
  onReview: (review: DeckReview) => void;
  onSearch: () => void;
  exporting: boolean;
  onDownload: () => void;
  onDownloadPdf: () => void;
  onHistory: () => void;
  commentsOn: boolean;
  /** Open (unresolved) comment threads. */
  openComments: number;
  onToggleComments: () => void;
  onPresent: (withPresenter?: boolean) => void;
  onFind: () => void;
  onKeys: () => void;
  onShare: () => void;
  /** Generate the deck again with new preferences (editors only). */
  onRegenerate: () => void;
  /** Put a new design (HTML, PDF, zip) in this deck's place (editors only). */
  onReplaceDeck: () => void;
  /** Where the canvas tools go (a portal from EditBar). */
  toolSlot: (el: HTMLElement | null) => void;
}) {
  /** A template, not a client deck: no review, regenerate or share. */
  const tpl = deck.template;
  const [moreOpen, setMoreOpen] = useState(false);
  const by = tpl
    ? 'Changes reach decks when they switch to this template'
    : deck.createdVia === 'mcp'
      ? `Made by ${deck.createdBy} with AI`
      : `Created by ${deck.createdBy}`;
  type Entry = [label: string, icon: ReactNode, run: () => void, hint?: string];
  const groups: Entry[][] = [
    canEdit
      ? [
          ...(tpl ? [] : [['Generate again…', <RefreshCw key="i" size={15} />, onRegenerate] as Entry, ['Replace the deck…', <FileUp key="i" size={15} />, onReplaceDeck, 'HTML, PDF, ZIP'] as Entry]),
          ['Version history', <History key="i" size={15} />, onHistory],
        ]
      : [],
    [
      ['Download HTML', <Download key="i" size={15} />, onDownload, 'offline file'],
      ['Download PDF', <FileText key="i" size={15} />, onDownloadPdf, 'print / email'],
    ],
    [
      ['Presenter view', <Presentation key="i" size={15} />, () => onPresent(true)],
      ['Find and replace', <Replace key="i" size={15} />, onFind, 'Ctrl+Shift+F'],
      ['Keyboard shortcuts', <Keyboard key="i" size={15} />, onKeys, '?'],
    ],
  ];
  return (
    <header className="topbar">
      <div className="topbar-start">
        <Link
          href={tpl ? '/templates' : '/decks'}
          className="icon-btn"
          aria-label={tpl ? 'All templates' : 'All decks'}
          title={tpl ? 'All templates' : 'All decks'}
        >
          <ArrowLeft size={18} />
        </Link>
        <div className="topbar-title">
          <DeckTitle title={deck.title} hint={by} editable={canEdit} onRename={onRename} />
          {tpl && (
            <em className="tpl-badge" title={by}>
              {tpl.official ? 'COdesign template' : 'Template'}
            </em>
          )}
        </div>
        {canEdit ? saveState : <span className="save-state">View only</span>}
        {!tpl && <ReviewControl review={deck.settings.review} me={me} readOnly={!canEdit} onChange={onReview} />}
        <PresenceAvatars peers={peers} slides={deck.slides} onGoTo={onGoTo} />
      </div>
      <div className="topbar-tools" ref={toolSlot} />
      <div className="topbar-actions">
        <button type="button" className="icon-btn" onClick={onSearch} title="Search settings and actions (Ctrl+K)" aria-label="Search settings and actions">
          <Search size={16} />
        </button>
        <button
          type="button"
          className={cls('icon-btn cmt-btn', commentsOn && 'on')}
          onClick={onToggleComments}
          title="Comments: pin notes on slides, @mention teammates"
          aria-label="Comments"
          aria-pressed={commentsOn}
        >
          <MessageSquare size={16} />
          {openComments > 0 && <span className="cmt-count">{openComments}</span>}
        </button>
        <div className="dl-menu">
          <button
            type="button"
            className={cls('icon-btn', moreOpen && 'on')}
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            title="More: generate again, replace the deck, history, download, presenter view, find, appearance"
            aria-label="More"
          >
            {exporting ? <Loader2 size={17} className="spin" /> : <MoreHorizontal size={18} />}
          </button>
          {moreOpen && (
            <>
              <div className="dl-scrim" onPointerDown={() => setMoreOpen(false)} />
              <div className="menu top-menu" role="menu">
                {groups
                  .filter((g) => g.length)
                  .map((g, gi) => (
                    <Fragment key={g[0][0]}>
                      {gi > 0 && <hr />}
                      {g.map(([label, icon, run, hint]) => (
                        <button
                          key={label}
                          type="button"
                          role="menuitem"
                          disabled={exporting && label.startsWith('Download')}
                          onClick={() => {
                            setMoreOpen(false);
                            run();
                          }}
                        >
                          {icon}
                          <span className="ctx-label">{label}</span>
                          {hint && <kbd>{hint}</kbd>}
                        </button>
                      ))}
                    </Fragment>
                  ))}
                <hr />
                <div className="top-menu-row">
                  <span>Appearance</span>
                  <ThemeSwitch compact />
                </div>
              </div>
            </>
          )}
        </div>
        {!tpl && (
          <Link href={`/decks/${encodeURIComponent(deck.id)}/views`} className="bar-btn" title="Who read it, and how long they spent on each slide">
            <ChartNoAxesColumn size={15} /> <span>Views</span>
          </Link>
        )}
        {!tpl && (
          <button type="button" className="bar-btn" onClick={onShare} title="Share a link with the client and see who watched">
            <Share2 size={15} /> <span>Share</span>
          </button>
        )}
        <button type="button" className="present-btn" onClick={() => onPresent()}>
          <Play size={14} /> Present
        </button>
      </div>
    </header>
  );
}
