'use client';

import Image from 'next/image';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LivingPet,
  type LivingPetAction,
  type LivingPetHandle,
} from '@/components/ui/living-pet';
import { Reveal } from '@/components/ui/reveal';
import type { Companion } from '@/lib/companions';
import { isTinyPixelSprite, preloadPetImage } from '@/lib/pet-assets';
import { abilityNames, trickNames } from '../../shared/abilities';
import './app-showcase.css';

interface CaptureItem {
  id: string;
  tag: string;
  label: string;
  kicker: string;
  title: string;
  description: string;
  image: string;
  width: number;
  height: number;
  compact?: boolean;
  highlights: readonly string[];
}

const CAPTURES: readonly CaptureItem[] = [
  {
    id: 'approval',
    tag: '01',
    label: 'Pet approvals',
    kicker: 'Two-Way Pet ↔ AI Agent Bridge',
    title: 'Approve tool calls right above your companion.',
    description:
      'When Claude Code, Codex, Gemini CLI, Antigravity, or Cursor asks permission or finishes a task, a crisp floating bubble pops directly above your pet with a live countdown and one-click Allow, Deny, or In app.',
    image: '/showcase/real-pet-approval.png',
    width: 440,
    height: 400,
    compact: true,
    highlights: [
      '45-second deadlock-safe countdown before falling back to terminal',
      'Compact grouped provider icons with session count badges above the pet',
      'Custom notifications from any script via --buddy-alert',
    ],
  },
  {
    id: 'focus',
    tag: '02',
    label: '6-tab pocket',
    kicker: 'Themed Desktop Pocket',
    title: 'Focus timer, tasks, and signature actions in one bubble.',
    description:
      'Click your companion to expand a dark, companion-themed pocket in Compact or Spacious sizing. Attach a focus preset to a task, enable Keep Awake during Focus, or trigger your pet’s signature ability.',
    image: '/showcase/real-pocket-focus.png',
    width: 880,
    height: 1000,
    highlights: [
      '11 custom companion themes with matching pixel habitat header strips',
      'Quick 25/5, 15/3, 50/10, and custom presets with Today’s breakdown',
      'Modular tabs — hide any tool you don’t use in Settings',
    ],
  },
  {
    id: 'usage',
    tag: '03',
    label: 'Usage & limits',
    kicker: '7-Day Local AI Telemetry',
    title: 'Track tokens, cached reads, and Codex plan limits locally.',
    description:
      'Bondex Buddy reads local session metadata for your allowed providers — displaying 7-day token breakdowns, active projects, tool calls, and live Codex 5-hour and weekly rate-limit gauges without cloud keys.',
    image: '/showcase/real-pocket-agents-usage.png',
    width: 880,
    height: 1000,
    highlights: [
      'Supports Claude Code, Codex, Gemini CLI, Antigravity, and Cursor',
      'Real-time 5-hour and weekly Codex allowance progress bars',
      'Zero external API calls — scans local transcripts only when allowed',
    ],
  },
  {
    id: 'ask',
    tag: '04',
    label: 'Quick Ask',
    kicker: 'Direct Local Agent Composer',
    title: 'Prompt any local coding agent without switching windows.',
    description:
      'Pick a provider chip, type a prompt, and press ⌘↵ to send directly to your local CLI or continue an active session. Replies pop straight back onto your companion as an alert bubble.',
    image: '/showcase/real-pocket-agents-ask.png',
    width: 880,
    height: 1000,
    highlights: [
      'One-click toggles for Pet Alerts, Interactive Approvals, and macOS Banners',
      'Built-in Test alert, Test approve, and Copy CLI shortcuts',
      'Session replies stay strictly in memory — never sent to any server',
    ],
  },
  {
    id: 'tools',
    tag: '05',
    label: 'Vitals & ports',
    kicker: 'Built-In Developer Utilities',
    title: 'CPU, memory, Keep Awake, listening ports, and snippets.',
    description:
      'Inspect live CPU, RAM, Disk, Battery, uptime, and local IP right inside the Tools tab. Toggle Keep Awake, spot and stop stuck dev servers on local TCP ports, and copy reusable text snippets.',
    image: '/showcase/real-pocket-tools.png',
    width: 880,
    height: 1000,
    highlights: [
      'Native OS sleep prevention (caffeinate on macOS, ExecutionState on Windows)',
      'Live local TCP port inspector with safe one-click process stop',
      'Zero background polling — vitals and ports inspect only while open',
    ],
  },
  {
    id: 'command',
    tag: '06',
    label: '⌘K palette',
    kicker: 'Keyboard-First Speed',
    title: 'Calculate, convert, inspect #hex, or run any action via ⌘K.',
    description:
      'Hit ⌘K or Ctrl+K anywhere in the pocket for an instant command bar: evaluate math, convert units, preview hex swatches, generate UUIDs, toggle Keep Awake, or trigger pet tricks and abilities.',
    image: '/showcase/real-pocket-command.png',
    width: 880,
    height: 1000,
    highlights: [
      'Inline calculator, unit conversions, color swatches, and UUID generator',
      'Jump straight to Quick Allow, any pocket tab, or saved text snippets',
      'Trigger pet signature abilities, stationary tricks, or head-pats',
    ],
  },
];

const EXTRA_CAPTURES: readonly CaptureItem[] = [
  {
    id: 'settings',
    tag: '07',
    label: 'Settings',
    kicker: 'Companion & Modular Preferences',
    title: '11 companions and modular toggles in one clean window.',
    description:
      'Switch between Blue Jelly, Ember, Moon, Moss, and seven Avengers anytime, toggle individual pocket tabs, configure water-break walks, Ghost Mode, and launch at login.',
    image: '/showcase/real-settings.png',
    width: 960,
    height: 1240,
    highlights: [
      'Visual 11-companion picker with instant theme synchronization',
      'Toggle Clipboard, Files, Notes, Agents, and Tools independently',
      'Session-safe companion switching keeps active focus timers running',
    ],
  },
  {
    id: 'quick-allow',
    tag: '08',
    label: 'Quick Allow',
    kicker: 'Zero-Config Local Setup',
    title: 'One-click onboarding with transparent local permissions.',
    description:
      'Auto-detects installed coding agents on your machine and lets you enable clipboard URL cleaning, local token counts, pet alerts, and water walks with a single click — revocable anytime.',
    image: '/showcase/real-quick-allow.png',
    width: 880,
    height: 1000,
    highlights: [
      'Byte-exact config backups before touching any local agent settings',
      'Auto-detects Codex, Claude Code, Gemini CLI, Antigravity & Cursor',
      'Every permission stays 100% local and revocable in one click',
    ],
  },
  {
    id: 'notes',
    tag: '09',
    label: 'Scratchpad',
    kicker: 'Multi-Tab Markdown Notes',
    title: 'Autosaved Markdown scratchpad with instant preview.',
    description:
      'Keep quick release checklists, code snippets, or meeting notes across multiple tabs with live Markdown preview, word counts, one-click Copy, and +Task conversion.',
    image: '/showcase/real-pocket-notes.png',
    width: 880,
    height: 1000,
    highlights: [
      'Instant Write / Preview switcher with owner-only local JSON storage',
      'Convert any scratchpad note directly into a Focus task',
      'Paired with URL-cleaning Clipboard and 24h drag-and-drop File Pouch',
    ],
  },
];

const ALL_CAPTURES = [...CAPTURES, ...EXTRA_CAPTURES];
const FEATURED_SIZES = '(max-width: 960px) 92vw, 410px';
const COMPACT_SIZES = '(max-width: 960px) 84vw, 320px';

const AGENT_PROVIDERS = [
  {
    id: 'claude',
    name: 'Claude Code',
    icon: '/mascots/claude.png',
    width: 24,
    height: 16,
    vector: false,
  },
  {
    id: 'codex',
    name: 'Codex',
    icon: '/mascots/codex.svg',
    width: 15,
    height: 15,
    vector: true,
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    icon: '/mascots/gemini.png',
    width: 16,
    height: 16,
    vector: false,
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    icon: '/mascots/antigravity.png',
    width: 16,
    height: 16,
    vector: false,
  },
  {
    id: 'cursor',
    name: 'Cursor',
    icon: '/mascots/cursor.png',
    width: 16,
    height: 16,
    vector: false,
  },
] as const;

export const AppShowcase = memo(function AppShowcase({
  companion,
  roster,
  activeIndex,
  onSelectCompanion,
  onWarmCompanion,
}: {
  companion: Companion;
  roster: readonly Companion[];
  activeIndex: number;
  onSelectCompanion: (index: number) => void;
  onWarmCompanion?: (index: number) => void;
}) {
  const [selectedId, setSelectedId] = useState<string>(CAPTURES[0].id);
  const [warmCaptureId, setWarmCaptureId] = useState<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [actionStatus, setActionStatus] = useState<{
    pet: string;
    text: string;
  } | null>(null);
  const actionPetRef = useRef<LivingPetHandle>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  const activeCapture =
    ALL_CAPTURES.find((c) => c.id === selectedId) ?? CAPTURES[0];
  const warmCapture =
    warmCaptureId && warmCaptureId !== activeCapture.id
      ? CAPTURES.find((c) => c.id === warmCaptureId)
      : undefined;
  const hero = 'kind' in companion;

  const fireAction = useCallback(
    (kind: LivingPetAction) => actionPetRef.current?.trigger(kind),
    [],
  );

  const handleLabMessage = useCallback(
    (text: string) =>
      setActionStatus((prev) =>
        prev?.pet === companion.id && prev.text === text
          ? prev
          : { pet: companion.id, text },
      ),
    [companion.id],
  );

  const openLightbox = useCallback((id: string) => {
    const idx = ALL_CAPTURES.findIndex((c) => c.id === id);
    if (idx < 0) return;
    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setLightboxIdx(idx);
  }, []);

  const closeLightbox = useCallback(() => {
    setLightboxIdx(null);
    const opener = restoreFocusRef.current;
    restoreFocusRef.current = null;
    if (opener?.isConnected) {
      requestAnimationFrame(() => opener.focus());
    }
  }, []);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const html = document.documentElement;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    html.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowRight')
        setLightboxIdx((i) =>
          i === null ? null : (i + 1) % ALL_CAPTURES.length,
        );
      else if (e.key === 'ArrowLeft')
        setLightboxIdx((i) =>
          i === null
            ? null
            : (i - 1 + ALL_CAPTURES.length) % ALL_CAPTURES.length,
        );
    };
    window.addEventListener('keydown', onKey);
    return () => {
      html.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [lightboxIdx, closeLightbox]);

  const labStatusText =
    actionStatus?.pet === companion.id && actionStatus.text
      ? actionStatus.text
      : `Hover & stroke ${companion.name} to pet`;

  return (
    <section
      className="field-section showcase-section"
      id="showcase"
      data-pocket-theme={companion.id}
      aria-labelledby="showcase-title"
    >
      <div className="showcase-ambient" aria-hidden="true" />

      <div className="showcase-head">
        <Reveal>
          <p className="field-label">Real desktop showcase</p>
          <h2 id="showcase-title">
            Real app. <em>Zero mockups.</em>
          </h2>
          <p>
            Every screen below is captured directly at 2× Retina from the real
            Bondex Buddy desktop app — alongside a live 60 fps playground for
            all eleven companions.
          </p>
        </Reveal>
        <div
          className="showcase-provider-strip"
          aria-label="Supported AI agents"
        >
          {AGENT_PROVIDERS.map((agent) => (
            <span key={agent.id} className="showcase-provider-badge">
              <Image
                src={agent.icon}
                alt=""
                width={agent.width}
                height={agent.height}
                unoptimized
                className={agent.vector ? 'mascot-svg' : 'mascot-pixel'}
              />
              {agent.name}
            </span>
          ))}
        </div>
      </div>

      {/* Primary Featured Real macOS Desktop Showcase */}
      <div className="showcase-desktop-shell">
        <div className="macos-menubar" aria-hidden="true">
          <div className="macos-menu-left">
            <span className="macos-apple"></span>
            <strong>Bondex Buddy</strong>
            <span>Focus</span>
            <span>Agents</span>
            <span>Tools</span>
          </div>
          <div className="macos-menu-right">
            <span className="menubar-buddy-icon">
              <Image
                src="/pets/blue-jelly.png"
                alt=""
                width={14}
                height={14}
                unoptimized
              />
            </span>
            <span>Live 2× capture</span>
            <span>Tue 2:48 PM</span>
          </div>
        </div>

        <div className="showcase-desktop-body">
          {/* Left column: Navigation tabs & authentic details */}
          <div className="showcase-rail">
            <div
              className="showcase-tab-list"
              role="tablist"
              aria-label="Real desktop captures"
            >
              {CAPTURES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={activeCapture.id === item.id}
                  className="showcase-rail-btn"
                  onPointerEnter={() => setWarmCaptureId(item.id)}
                  onFocus={() => setWarmCaptureId(item.id)}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span className="rail-num">{item.tag}</span>
                  <span className="rail-label">{item.label}</span>
                </button>
              ))}
            </div>

            <div className="showcase-detail" key={activeCapture.id}>
              <p className="showcase-kicker">{activeCapture.kicker}</p>
              <h3>{activeCapture.title}</h3>
              <p>{activeCapture.description}</p>
              <ul className="showcase-points">
                {activeCapture.highlights.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              <div className="showcase-detail-actions">
                <button
                  type="button"
                  className="showcase-zoom-btn"
                  onClick={() => openLightbox(activeCapture.id)}
                >
                  Inspect full resolution ⤢
                </button>
              </div>
            </div>
          </div>

          {/* Right column: Real desktop wallpaper + genuine 2x Retina transparent app capture */}
          <div className="showcase-viewport">
            {warmCapture && (
              <div className="showcase-preload" aria-hidden="true">
                <Image
                  src={warmCapture.image}
                  alt=""
                  width={warmCapture.width}
                  height={warmCapture.height}
                  sizes={warmCapture.compact ? COMPACT_SIZES : FEATURED_SIZES}
                  quality={90}
                  loading="eager"
                />
              </div>
            )}
            <div className="showcase-bg-editor" aria-hidden="true">
              <div className="bg-editor-dots">
                <span />
                <span />
                <span />
                <small>roaming.rs — Bondex-Buddy</small>
              </div>
              <pre>
                <code>{`fn ease(t: f64) -> f64 {\n  let t = t.clamp(0.0, 1.0);\n  t * t * t * (t * (6.0 * t - 15.0) + 10.0)\n}\n\n// Companion-aware bounds & Dock peeks\npub fn tick(&mut self, window: &WebviewWindow)`}</code>
              </pre>
            </div>

            <button
              key={activeCapture.id}
              type="button"
              className={
                activeCapture.compact
                  ? 'showcase-real-shot is-compact'
                  : 'showcase-real-shot'
              }
              onClick={() => openLightbox(activeCapture.id)}
              aria-label={`Inspect full resolution capture: ${activeCapture.title}`}
            >
              <Image
                src={activeCapture.image}
                alt={activeCapture.title}
                width={activeCapture.width}
                height={activeCapture.height}
                sizes={activeCapture.compact ? COMPACT_SIZES : FEATURED_SIZES}
                quality={90}
                loading="eager"
              />
              <span className="shot-zoom-badge">Click to expand ⤢</span>
            </button>

            <div className="macos-dock" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
        </div>
      </div>

      {/* Asymmetric Bento Feature Grid */}
      <div className="showcase-bento">
        {/* Bento 1 (Wide): Live 60 fps Stay-Still Pet Playground */}
        <article className="bento-card bento-wide bento-pet-lab">
          <div className="bento-header">
            <div>
              <span className="bento-eyebrow">Live 60 fps interaction lab</span>
              <h3>Interactive even when parked.</h3>
              <p>
                Stroke directly across <strong>{companion.name}</strong> to pet
                them, or trigger every stay-still action right here.
              </p>
            </div>
            <div
              className="bento-pet-pills"
              role="group"
              aria-label="Test any companion live"
            >
              {roster.map((pet, idx) => {
                const tinySprite = isTinyPixelSprite(pet.image);
                return (
                  <button
                    key={pet.id}
                    type="button"
                    data-pocket-theme={pet.id}
                    aria-pressed={idx === activeIndex}
                    title={`Test ${pet.name}`}
                    onPointerEnter={() => {
                      preloadPetImage(pet.image);
                      onWarmCompanion?.(idx);
                    }}
                    onFocus={() => {
                      preloadPetImage(pet.image);
                      onWarmCompanion?.(idx);
                    }}
                    onClick={() => onSelectCompanion(idx)}
                  >
                    <Image
                      src={pet.image}
                      alt={pet.name}
                      width={22}
                      height={22}
                      sizes="24px"
                      quality={tinySprite ? undefined : 90}
                      unoptimized={tinySprite}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bento-lab-stage">
            <div className="bento-lab-canvas">
              <span className="bento-lab-status">{labStatusText}</span>
              <div className="bento-live-pet-box">
                <LivingPet
                  key={`bento-${companion.id}`}
                  kind={hero ? companion.kind : companion.id}
                  hero={hero ? companion.id : undefined}
                  name={companion.name}
                  image={companion.image}
                  actionRef={actionPetRef}
                  onMessage={handleLabMessage}
                />
              </div>
            </div>

            <div className="bento-lab-controls">
              <button
                type="button"
                className="lab-action-btn is-primary"
                onClick={() => fireAction('ability')}
              >
                <span>✦ {abilityNames[companion.id]}</span>
                <kbd>Click / Enter</kbd>
              </button>
              <button
                type="button"
                className="lab-action-btn"
                onClick={() => fireAction('trick')}
              >
                <span>◈ {trickNames[companion.id]}</span>
                <kbd>Shift+Click / T</kbd>
              </button>
              <button
                type="button"
                className="lab-action-btn"
                onClick={() => fireAction('pat')}
              >
                <span>♡ Head-pat bliss</span>
                <kbd>Stroke / H</kbd>
              </button>
              <button
                type="button"
                className="lab-action-btn"
                onClick={() => fireAction('drop')}
              >
                <span>↓ Carry &amp; elastic drop</span>
                <kbd>Drag</kbd>
              </button>
            </div>
          </div>
        </article>

        {/* Bento 2: Real Settings Window */}
        <article className="bento-card bento-capture-card">
          <div className="bento-copy">
            <span className="bento-eyebrow">Real Settings Window</span>
            <h3>11 companions. Modular tools.</h3>
            <p>
              Switch companions without losing your timer, toggle individual
              pocket tabs, or enable Ghost Mode.
            </p>
          </div>
          <button
            type="button"
            className="bento-capture-stage is-window"
            onClick={() => openLightbox('settings')}
            aria-label="Inspect real Bondex Buddy Settings window"
          >
            <Image
              src="/showcase/real-settings.png"
              alt="Real Bondex Buddy Settings window with 11-companion picker"
              width={960}
              height={1240}
              sizes="(max-width: 1040px) 86vw, 340px"
              quality={90}
            />
            <span className="stage-zoom-pill" aria-hidden="true">
              Inspect ⤢
            </span>
          </button>
        </article>

        {/* Bento 3: Real Quick Allow Setup */}
        <article className="bento-card bento-capture-card">
          <div className="bento-copy">
            <span className="bento-eyebrow">One-Click Quick Allow</span>
            <h3>Zero-config local setup.</h3>
            <p>
              Auto-detects installed AI CLIs, URL-cleaning clipboard, pet
              alerts, and water walks — revocable anytime.
            </p>
          </div>
          <button
            type="button"
            className="bento-capture-stage is-floating"
            onClick={() => openLightbox('quick-allow')}
            aria-label="Inspect real Quick Allow onboarding dialog"
          >
            <Image
              src="/showcase/real-quick-allow.png"
              alt="Real Bondex Buddy Quick Allow setup"
              width={880}
              height={1000}
              sizes="(max-width: 1040px) 86vw, 340px"
              quality={90}
            />
            <span className="stage-zoom-pill" aria-hidden="true">
              Inspect ⤢
            </span>
          </button>
        </article>

        {/* Bento 4: Real Markdown Scratchpad */}
        <article className="bento-card bento-capture-card">
          <div className="bento-copy">
            <span className="bento-eyebrow">Markdown Scratchpad</span>
            <h3>Autosaved multi-tab notes.</h3>
            <p>
              Keep release checklists and snippets across tabs with live
              Markdown preview and one-click +Task conversion.
            </p>
          </div>
          <button
            type="button"
            className="bento-capture-stage is-floating"
            onClick={() => openLightbox('notes')}
            aria-label="Inspect real Scratchpad Markdown tab"
          >
            <Image
              src="/showcase/real-pocket-notes.png"
              alt="Real Bondex Buddy Markdown Scratchpad"
              width={880}
              height={1000}
              sizes="(max-width: 1040px) 86vw, 340px"
              quality={90}
            />
            <span className="stage-zoom-pill" aria-hidden="true">
              Inspect ⤢
            </span>
          </button>
        </article>

        {/* Bento 4 (Full-width): Native Architecture Spec Bar */}
        <div className="bento-metrics-strip">
          <div>
            <strong>11</strong>
            <span>Pixel companions &amp; themes</span>
          </div>
          <div>
            <strong>60 fps</strong>
            <span>Smooth stay-still &amp; roam engine</span>
          </div>
          <div>
            <strong>6 tabs</strong>
            <span>Modular pocket + ⌘K palette</span>
          </div>
          <div>
            <strong>5 CLIs</strong>
            <span>Two-way local AI agent bridge</span>
          </div>
          <div>
            <strong>0 bytes</strong>
            <span>Cloud telemetry · 100% local Rust</span>
          </div>
        </div>
      </div>

      {/* Full-Resolution Real Capture Lightbox */}
      {lightboxIdx !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="showcase-lightbox"
            data-pocket-theme={companion.id}
            role="dialog"
            aria-modal="true"
            aria-label={ALL_CAPTURES[lightboxIdx].title}
            onClick={closeLightbox}
          >
            <div
              className="lightbox-inner"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="lightbox-bar">
                <div>
                  <span className="lightbox-kicker">
                    {ALL_CAPTURES[lightboxIdx].tag} / {ALL_CAPTURES.length} ·{' '}
                    {ALL_CAPTURES[lightboxIdx].kicker}
                  </span>
                  <strong>{ALL_CAPTURES[lightboxIdx].title}</strong>
                </div>
                <div className="lightbox-nav">
                  <button
                    type="button"
                    aria-label="Previous capture"
                    onClick={() =>
                      setLightboxIdx(
                        (lightboxIdx - 1 + ALL_CAPTURES.length) %
                          ALL_CAPTURES.length,
                      )
                    }
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    aria-label="Next capture"
                    onClick={() =>
                      setLightboxIdx((lightboxIdx + 1) % ALL_CAPTURES.length)
                    }
                  >
                    →
                  </button>
                  <button
                    ref={closeButtonRef}
                    type="button"
                    aria-label="Close lightbox"
                    onClick={closeLightbox}
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div className="lightbox-media">
                <Image
                  src={ALL_CAPTURES[lightboxIdx].image}
                  alt={ALL_CAPTURES[lightboxIdx].title}
                  width={ALL_CAPTURES[lightboxIdx].width}
                  height={ALL_CAPTURES[lightboxIdx].height}
                  sizes="(max-width: 768px) 92vw, 680px"
                  quality={90}
                />
              </div>
              <p className="lightbox-caption">
                {ALL_CAPTURES[lightboxIdx].description}
              </p>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
});
