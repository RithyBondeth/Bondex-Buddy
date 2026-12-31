import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ImageResponse } from 'next/og';
import { RELEASE_TAG } from '@/lib/release';

export const alt =
  'Bondex Buddy — 11 animated 60 fps pixel desktop companions, 6-tab developer pocket, and two-way local AI agent bridge';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default async function OpenGraphImage() {
  const spriteBytes = await readFile(
    path.join(process.cwd(), 'public', 'pets', 'blue-jelly.png'),
  );
  const spriteSrc = `data:image/png;base64,${spriteBytes.toString('base64')}`;

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '62px 72px',
        background:
          'radial-gradient(circle at 82% 38%, rgba(105, 222, 245, 0.24), transparent 52%), radial-gradient(circle at 18% 82%, rgba(72, 143, 197, 0.2), transparent 55%), linear-gradient(155deg, #0c1628 0%, #070b13 100%)',
        color: '#eef6ff',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            fontSize: '26px',
            fontWeight: 700,
            letterSpacing: '-0.03em',
          }}
        >
          <img
            src={spriteSrc}
            alt=""
            width={44}
            height={44}
            style={{ imageRendering: 'pixelated' }}
          />
          <span>Bondex Buddy</span>
        </div>
        <div
          style={{
            display: 'flex',
            padding: '8px 18px',
            borderRadius: '999px',
            border: '1px solid rgba(123, 232, 220, 0.45)',
            background: 'rgba(16, 28, 48, 0.85)',
            color: '#7be8dc',
            fontSize: '18px',
            fontWeight: 700,
          }}
        >
          {RELEASE_TAG} · macOS + Homebrew Cask
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '48px',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            maxWidth: '720px',
            gap: '18px',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              fontSize: '74px',
              fontWeight: 700,
              lineHeight: 1.0,
              letterSpacing: '-0.05em',
            }}
          >
            <span>A little life</span>
            <span style={{ color: '#7be8dc' }}>on your desk.</span>
          </div>
          <div
            style={{
              fontSize: '25px',
              lineHeight: 1.45,
              color: '#b8cde0',
            }}
          >
            11 animated 60 fps pixel companions, a 6-tab modular developer
            pocket, and two-way alerts &amp; Quick Ask for 5 local AI coding
            CLIs.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '250px',
            height: '250px',
            borderRadius: '36px',
            border: '1px solid rgba(123, 232, 220, 0.35)',
            background:
              'radial-gradient(circle at 50% 50%, rgba(105, 222, 245, 0.24), rgba(11, 19, 34, 0.92) 72%)',
          }}
        >
          <img
            src={spriteSrc}
            alt=""
            width={168}
            height={168}
            style={{ imageRendering: 'pixelated' }}
          />
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          gap: '14px',
          fontSize: '18px',
          color: '#c7ddf0',
        }}
      >
        {[
          '11 Pixel Companions',
          '6-Tab Pocket + Cmd+K',
          'Claude · Codex · Gemini · Cursor',
          '100% Local Rust',
        ].map((item) => (
          <div
            key={item}
            style={{
              display: 'flex',
              padding: '8px 16px',
              borderRadius: '999px',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              background: 'rgba(13, 22, 39, 0.88)',
            }}
          >
            {item}
          </div>
        ))}
      </div>
    </div>,
    size,
  );
}
