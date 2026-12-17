/**
 * Stand-alone deck player for the "Download for client" export.
 * Bundled by app/player/bundle/route.ts; the exported HTML file carries this script,
 * the styles and the deck JSON, so it opens offline in any browser.
 */
import '../app/globals.css';
import './fonts.css';
import { createRoot } from 'react-dom/client';
import type { Deck } from '@pm-deck/shared';
import { Player } from '@/components/deck/Player';

const data = document.getElementById('deck-data')?.textContent;
const root = document.getElementById('root');
if (data && root) createRoot(root).render(<Player deck={JSON.parse(data) as Deck} />);
