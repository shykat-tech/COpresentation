import type { Metadata, Viewport } from 'next';
// Poppins: COdesign's typeface, the app's own interface and the house template's headings.
import '@fontsource/poppins/200.css';
import '@fontsource/poppins/300.css';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/400-italic.css';
// Font library (packages/shared/src/fonts.ts): bundled, so presenting never needs a font CDN.
import '@fontsource-variable/inter-tight';
import '@fontsource-variable/inter';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/manrope';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/outfit';
import '@fontsource-variable/sora';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/montserrat';
import '@fontsource-variable/syne';
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/unbounded';
import '@fontsource-variable/playfair-display';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/lora';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/caveat';
import '@fontsource-variable/dm-sans/wght-italic.css';
import '@fontsource-variable/plus-jakarta-sans/wght-italic.css';
import '@fontsource-variable/montserrat/wght-italic.css';
import '@fontsource-variable/playfair-display/wght-italic.css';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@fontsource-variable/lora/wght-italic.css';
import '@fontsource-variable/jetbrains-mono/wght-italic.css';
import '@fontsource/bebas-neue/400.css';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import './globals.css';
import { AuthGate } from '@/lib/auth';
import { DialogHost } from '@/lib/dialog';
import { UndoHost } from '@/lib/undo';
import { GlidingHighlight } from '@/components/app/GlidingHighlight';
import { AppLight } from '@/components/app/AppLight';
import { AnimatedFavicon } from '@/components/app/AnimatedFavicon';
import { THEME_BOOT, ThemeKeeper } from '@/lib/theme';

export const metadata: Metadata = {
  title: 'COpresentation · COdesign',
  description: 'Pitch decks with COdesign’s brand, references and voice.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Browser extensions (e.g. ColorZilla adds cz-shortcut-listen) inject attributes on
    // <html>/<body> before React loads; ignore those attribute-only mismatches.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Light / dark before the first paint (lib/theme.ts) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body suppressHydrationWarning>
        <ThemeKeeper />
        <AnimatedFavicon />
        <AuthGate>
          <AppLight />
          {children}
        </AuthGate>
        <DialogHost />
        <UndoHost />
        <GlidingHighlight />
      </body>
    </html>
  );
}
