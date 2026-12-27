'use client';

import { useCallback, useState, type MutableRefObject } from 'react';
import type { Deck } from '@pm-deck/shared';
import { exportDeckHtml } from '@/lib/exportDeck';
import { openPopup } from '@/lib/popup';

/**
 * Downloads for the client: the offline HTML file, or a PDF through a print window (PrintDeck), both from the deck
 * as saved right now. `note` = the message shown in the editor afterwards (also used by other blocked pop-ups).
 */
export function useDeckExport(deckRef: MutableRefObject<Deck | null>, flushAll: () => Promise<void>) {
  const [exporting, setExporting] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [printWin, setPrintWin] = useState<Window | null>(null);

  /** PDF: a print window with every shown slide (the browser's "Save as PDF"). */
  const downloadPdf = async () => {
    const w = openPopup('copresentation-print', 'popup,width=1340,height=860');
    if (!w) return setNote('The browser blocked the PDF window. Allow pop-ups for this site and try again.');
    await flushAll();
    setPrintWin(w);
  };
  const download = async () => {
    await flushAll();
    const deck = deckRef.current;
    if (!deck) return;
    setExporting(true);
    setNote(null);
    try {
      const out = await exportDeckHtml(deck);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(out.blob);
      a.download = out.fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      const mb = (out.blob.size / 1048576).toFixed(1);
      setNote(
        out.missed.length
          ? `Downloaded ${out.fileName} (${out.slides} slides, ${mb} MB). ${out.missed.length} image(s) could not be packed in and need internet to show.`
          : `Downloaded ${out.fileName} (${out.slides} slides, ${mb} MB). It opens offline in any browser.`,
      );
    } catch (err) {
      setNote('The download didn’t work. Check your connection and try again.');
    } finally {
      setExporting(false);
    }
  };
  const closePrint = useCallback(() => {
    setPrintWin((w) => {
      if (w && !w.closed) w.close();
      return null;
    });
  }, []);

  return { exporting, note, setNote, download, downloadPdf, printWin, closePrint };
}
