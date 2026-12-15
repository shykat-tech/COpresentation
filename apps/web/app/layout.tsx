import type { Metadata, Viewport } from 'next';
import '@fontsource/poppins/200.css';
import '@fontsource/poppins/300.css';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import '@fontsource-variable/inter-tight';
import './globals.css';
import { AuthGate } from '@/lib/auth';
import { AnimatedFavicon } from '@/components/app/AnimatedFavicon';

export const metadata: Metadata = {
  title: 'COpresentation · COdesign',
  description: 'Pitch decks with COdesign’s brand, references and voice.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0a0a0b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Browser extensions (e.g. ColorZilla adds cz-shortcut-listen) inject attributes on
    // <html>/<body> before React loads; ignore those attribute-only mismatches.
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <AnimatedFavicon />
        <AuthGate>{children}</AuthGate>
      </body>
    </html>
  );
}
