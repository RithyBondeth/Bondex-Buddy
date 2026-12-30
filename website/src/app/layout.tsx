import type { Metadata } from 'next';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/pixelify-sans';
import './globals.css';
import { MotionPreferences } from '@/components/motion-preferences';

export const metadata: Metadata = {
  title: 'Bondex Buddy | Pixel companions & local developer pocket',
  description:
    'Eleven animated 60 fps desktop companions with stay-still petting and tricks, a 6-tab modular pocket (Focus, Clipboard, Files, Agents, Notes, Tools), and two-way alerts, approvals, and Quick Ask for Claude Code, Codex, Gemini CLI, Antigravity, and Cursor.',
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
