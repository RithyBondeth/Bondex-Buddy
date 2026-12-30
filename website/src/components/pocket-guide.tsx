'use client';
import { useState } from 'react';

const tools = [
  {
    name: 'Focus',
    icon: '◷',
    title: 'Give one task your full attention.',
    description:
      'Pick a to-do, attach a preset (25/5, 50/10, 15/3, or custom), and start a session. Enable Keep Awake during Focus, track Today’s completed rounds, and set gentle Water break walks.',
    sample: '25:00',
    caption: 'Focus + tasks + water breaks',
    rows: [
      'Ship smooth 60 fps pet actions',
      'Keep Awake during Focus · 3 rounds today',
    ],
  },
  {
    name: 'Clipboard',
    icon: '≡',
    title: 'Search, pin, and auto-clean links.',
    description:
      'Opt-in local clipboard history with instant search, pinned entries, and automatic URL tracking-parameter removal (utm_*, fbclid, gclid). Turn any clip straight into a task.',
    sample: 'Aa',
    caption: 'Local clipboard + URL cleaner',
    rows: [
      'https://bondex-buddy.vercel.app',
      'Tracking params stripped · pin or turn into task',
    ],
  },
  {
    name: 'Files',
    icon: '▱',
    title: 'A pocket for files in transit.',
    description:
      'Drag files from Finder or File Explorer onto your companion — they perk up to catch it! Drag copies right back out, extend by +24h, or let temporary copies expire automatically.',
    sample: '24h',
    caption: 'Temporary file pouch',
    rows: [
      'release-preview.png · 42 KB',
      'Drag back out anytime · +24h extend',
    ],
  },
  {
    name: 'Agents',
    icon: '⌁',
    title: 'Two-way AI agent command center.',
    description:
      'One-click Quick Allow connects Claude Code, Codex, Gemini CLI, Antigravity, and Cursor. View 7-day Projects, token & Codex rate-limit gauges, Handoffs, Quick Ask composer, and floating approvals above your pet.',
    sample: '5 CLI',
    caption: 'Projects · Usage · Handoffs · Ask',
    rows: [
      'Claude Code · Approve command?',
      'Allow / Deny on pet · or reply in Ask',
    ],
  },
  {
    name: 'Notes',
    icon: '✎',
    title: 'Multi-tab Markdown scratchpad.',
    description:
      'Jot down quick thoughts, meeting snippets, or checklists across multiple autosaved Markdown tabs with live preview and one-click copy — stored locally with owner-only permissions.',
    sample: 'MD',
    caption: 'Autosaved scratchpad',
    rows: [
      '# Release checklist · 3 tabs',
      'Instant Markdown preview · saved locally',
    ],
  },
  {
    name: 'Tools',
    icon: '⚙',
    title: 'System vitals, Keep Awake, ports & snippets.',
    description:
      'Inspect live CPU, RAM, Disk, Battery, and local IP, toggle Keep Awake to prevent display sleep, stop stuck local dev ports, and expand reusable text snippets via ⌘K.',
    sample: '⌘K',
    caption: 'Vitals · Awake · Ports · Snippets',
    rows: [
      'CPU 18% · Keep Awake ON · :1420 vite',
      'Hide unused tabs anytime in Settings',
    ],
  },
] as const;

export function PocketGuide() {
  const [index, setIndex] = useState(0);
  const item = tools[index];
  return (
    <div className="guide-console">
      <div
        className="guide-controls"
        role="group"
        aria-label="Explore all six pocket tools"
      >
        {tools.map((tool, i) => (
          <button
            type="button"
            aria-pressed={index === i}
            key={tool.name}
            onClick={() => setIndex(i)}
          >
            <span aria-hidden="true">{tool.icon}</span>
            {tool.name}
          </button>
        ))}
      </div>
      <div className="guide-page" key={item.name} aria-live="polite">
        <div>
          <h3>{item.title}</h3>
          <p>{item.description}</p>
        </div>
        <div className="guide-sample">
          <small>{item.caption} · example</small>
          <strong>{item.sample}</strong>
          <b>{item.rows[0]}</b>
          <small>{item.rows[1]}</small>
        </div>
      </div>
    </div>
  );
}
