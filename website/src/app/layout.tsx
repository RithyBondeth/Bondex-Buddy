import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/pixelify-sans';
import './globals.css';
import { MotionPreferences } from '@/components/motion-preferences';
import { REPOSITORY_URL, SITE_URL } from '@/lib/release';

const TITLE =
  'Bondex Buddy — Pixel Desktop Companions & Local Developer Pocket';
const DESCRIPTION =
  'Eleven 60 fps pixel desktop companions for macOS with stay-still petting, a 6-tab developer pocket, and two-way local AI agent alerts & Quick Ask for Claude Code, Codex, Gemini CLI, Antigravity, and Cursor.';

export const viewport: Viewport = {
  themeColor: '#070b13',
  colorScheme: 'dark',
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: TITLE,
    template: '%s | Bondex Buddy',
  },
  description: DESCRIPTION,
  applicationName: 'Bondex Buddy',
  category: 'Developer Tools',
  keywords: [
    'Bondex Buddy',
    'macOS desktop companion',
    'pixel desktop pet',
    'local developer pocket',
    'Claude Code desktop notifications',
    'Codex usage limits',
    'Gemini CLI',
    'Antigravity',
    'Cursor',
    'focus timer macOS',
    'Homebrew cask',
    'Tauri Rust desktop app',
  ],
  authors: [{ name: 'Rithy Bondeth', url: 'https://github.com/RithyBondeth' }],
  creator: 'Rithy Bondeth',
  publisher: 'Bondex Buddy',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'Bondex Buddy',
    locale: 'en_US',
    title: TITLE,
    description: DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  other: {
    'source-repository': REPOSITORY_URL,
  },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>
        <noscript>
          <style>{`[data-reveal] { opacity: 1 !important; transform: none !important; }`}</style>
        </noscript>
        <MotionPreferences>{children}</MotionPreferences>
      </body>
    </html>
  );
}
