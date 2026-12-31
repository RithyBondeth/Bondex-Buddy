import Image from 'next/image';
import { FieldBackground } from '@/components/field-background';
import { CompanionHero } from '@/components/companion-hero';
import { FocusPlayground } from '@/components/focus-playground';
import { Reveal } from '@/components/ui/reveal';
import { PocketGuide } from '@/components/pocket-guide';
import { BrewInstallPill } from '@/components/brew-install-pill';
import { repository } from '@/lib/companions';
import {
  BREW_UPGRADE_COMMAND,
  getReleaseDownloads,
  MACOS_DMG_FILENAME,
  QUARANTINE_COMMAND,
  RELEASE_TAG,
  RELEASE_VERSION,
  RELEASES_PAGE_URL,
  SITE_URL,
  SOURCE_BUILD_URL,
} from '@/lib/release';
import blueJellyIcon from './icon.png';
import './field-guide.css';

const questions = [
  [
    'How do I choose a companion and customize pocket tools?',
    'Open Settings → Companion to pick Blue Jelly, Ember, Moon, Moss, or any of the seven Avengers — each brings its own themed pocket, roaming style, stationary trick, and signature ability. In the same panel, switch between Compact and Spacious pocket layouts or toggle individual tabs (Clipboard, Files, Notes, Agents, Tools) on and off. Your timer, tasks, and progress carry over when switching.',
  ],
  [
    'Can my pet stay still — and still be interactive?',
    'Yes. Turn off Playful roaming in Companion settings to park your pet (roaming also pauses automatically during focus sessions). Even while staying still, every companion tracks your approaching cursor, responds to hover-petting with happy eyes and hearts/bubbles, performs autonomous stationary tricks, and reacts to Shift+Click (or P), Alt+Click (or T), H for head-pats, and drag-and-drop landings. Reduced-motion preferences are honored and sound starts muted.',
  ],
  [
    'How do AI coding agents and two-way pet alerts work?',
    'Use one-click Quick Allow in the pocket or menu bar to connect locally installed Claude Code, Codex, Gemini CLI, Antigravity, and Cursor sessions. View 7-day Projects, token and Codex rate-limit Usage gauges, Handoffs, and prompt or continue sessions directly via Agents → Ask. Optional Pet message alerts and Approve permissions on pet let you click Allow, Deny, or In app right above your companion — or send custom notifications with --buddy-alert.',
  ],
  [
    'What everyday desktop utilities are built into the pocket?',
    'Six modular tabs plus a ⌘K / Ctrl+K Quick Command Bar: Focus (custom presets, task list, reminders, Keep Awake during Focus, and Water break walks), Clipboard (search, pins, and automatic local URL tracker cleaning), Files (drag-and-drop 24h File Pouch), Agents, Notes (multi-tab autosaved Markdown Scratchpad), and Tools (CPU/RAM/Disk/Battery vitals, Keep Awake, listening TCP ports inspector, and reusable Text Snippets).',
  ],
  [
    'What stays private on my device?',
    'Everything. Bondex Buddy has no accounts, analytics, telemetry, cloud storage, or application network calls. Cursor coordinates are used transiently for hit-testing and gaze without ever being logged. Tasks, clips, scratchpad notes, snippets, temporary pouch files, and allowed local agent metadata stay on your machine, and every agent hook keeps a byte-exact backup and is revocable in one click.',
  ],
];

function Brand() {
  return (
    <a
      className="field-brand"
      href="#main-content"
      aria-label="Bondex Buddy home"
    >
      <Image
        src="/pets/blue-jelly.png"
        alt=""
        width={40}
        height={40}
        unoptimized
      />
      <span>Bondex Buddy</span>
    </a>
  );
}

export default function Home() {
  const { primary, extras } = getReleaseDownloads();
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: 'Bondex Buddy',
        url: SITE_URL,
      },
      {
        '@type': 'SoftwareApplication',
        name: 'Bondex Buddy',
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'macOS, Windows',
        softwareVersion: RELEASE_VERSION,
        url: SITE_URL,
        downloadUrl: primary.href,
        releaseNotes: RELEASES_PAGE_URL,
        image: `${SITE_URL}/opengraph-image`,
        description:
          'Eleven animated 60 fps pixel desktop companions with stay-still petting and tricks, a 6-tab modular developer pocket, and two-way local AI agent alerts and Quick Ask for Claude Code, Codex, Gemini CLI, Antigravity, and Cursor.',
        isAccessibleForFree: true,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        author: {
          '@type': 'Person',
          name: 'Rithy Bondeth',
          url: 'https://github.com/RithyBondeth',
        },
        featureList: [
          '11 animated 60 fps pixel desktop companions',
          'Stay-still petting, head-pats, autonomous tricks, and signature abilities',
          '6-tab modular pocket (Focus, Clipboard, Files, Agents, Notes, Tools) + ⌘K command bar',
          'Two-way local AI agent alerts, Allow/Deny approvals, usage gauges, and Quick Ask',
          '100% local Rust + Tauri architecture with zero accounts or telemetry',
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: questions.map(([name, text]) => ({
          '@type': 'Question',
          name,
          acceptedAnswer: {
            '@type': 'Answer',
            text,
          },
        })),
      },
    ],
  };

  return (
    <FieldBackground>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, '\\u003c'),
        }}
      />
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="site-header">
        <Brand />
        <nav aria-label="Main navigation">
          <div className="field-nav-links">
            <a href="#showcase">Showcase</a>
            <a href="#desktop-tools">Pocket tools</a>
            <a href="#companions">Companions</a>
            <a href="#avengers">Avengers</a>
          </div>
          <a className="button button-small" href="#get-the-app">
            <span aria-hidden="true">↓</span> Download
          </a>
        </nav>
      </header>
      <main id="main-content">
        <CompanionHero
          downloadLabel={primary.label}
          downloadHref={primary.href}
        >
          <section
            className="field-section toolkit"
            id="desktop-tools"
            aria-labelledby="toolkit-title"
          >
            <Reveal>
              <p className="field-label">The modular pocket</p>
              <h2 id="toolkit-title">
                Small window.
                <br />
                <em>Six real tools.</em>
              </h2>
              <p>
                Click your desktop pet or press ⌘K to open the command bar. Six
                modular tabs — in Compact or Spacious sizing — keep focus, clean
                clips, temporary files, AI agents, Markdown notes, and system
                utilities one click away.
              </p>
            </Reveal>
            <PocketGuide />
          </section>
          <section
            className="field-section focus-lab"
            id="how-it-works"
            aria-labelledby="focus-title"
          >
            <Reveal>
              <p className="field-label">Interactive timer</p>
              <h2 id="focus-title">
                Find your <em>focus.</em>
              </h2>
              <p>
                Try the timer here. Ember settles into work for a focus session
                and changes pose for a break. In the desktop app, attach a task,
                enable Keep Awake during Focus, and let your pet walk over with
                a water-break reminder between sessions.
              </p>
            </Reveal>
            <Reveal>
              <FocusPlayground />
            </Reveal>
          </section>
        </CompanionHero>
        <section
          className="field-section field-faq"
          aria-labelledby="guide-title"
        >
          <Reveal>
            <p className="field-label">Desktop guide</p>
            <h2 id="guide-title">
              Make it <em>yours.</em>
            </h2>
          </Reveal>
          <div>
            {questions.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section
          className="field-release"
          id="get-the-app"
          aria-labelledby="release-title"
        >
          <Image
            className="field-release-bg"
            src="/habitat/scenes/forest.webp"
            alt=""
            fill
            sizes="100vw"
            aria-hidden="true"
          />
          <div className="field-release-inner">
            <Image
              className="field-release-icon"
              src={blueJellyIcon}
              alt=""
              width={64}
              height={64}
              unoptimized
            />
            <p className="field-label">
              Latest release · {RELEASE_TAG} · macOS · 100% Local
            </p>
            <h2 id="release-title">
              Bring a buddy <em>home.</em>
            </h2>
            <p>
              Install the latest Bondex Buddy build via direct disk image or one
              Homebrew Cask command — zero accounts, analytics, or cloud keys.
            </p>

            <div className="release-options">
              <article className="release-option-card">
                <span className="release-option-tag">
                  Option 01 · Manual Download
                </span>
                <h3>Direct macOS installer</h3>
                <p>
                  Download <code>{MACOS_DMG_FILENAME}</code> for Apple Silicon
                  Macs, open the disk image, and drag{' '}
                  <strong>Bondex Buddy</strong> into{' '}
                  <strong>Applications</strong>.
                </p>
                <div className="release-option-actions">
                  <a
                    className="button button-primary"
                    href={primary.href}
                    download
                  >
                    <span aria-hidden="true">↓</span> {primary.label}
                  </a>
                  {extras.map((item) => (
                    <a
                      key={item.id}
                      className="release-secondary-btn"
                      href={item.href}
                      download
                    >
                      {item.label}
                    </a>
                  ))}
                </div>
                <div className="release-option-links">
                  <a href={RELEASES_PAGE_URL} rel="noopener noreferrer">
                    Release notes on GitHub ↗
                  </a>
                  <a href={SOURCE_BUILD_URL} rel="noopener noreferrer">
                    Build from source (Intel / Windows) ↗
                  </a>
                </div>
              </article>

              <article className="release-option-card">
                <span className="release-option-tag">
                  Option 02 · Homebrew Cask
                </span>
                <h3>One-paste terminal setup</h3>
                <p>
                  Copies both <code>brew tap</code> and{' '}
                  <code>brew install --cask</code> for instant installation on
                  macOS.
                </p>
                <div className="release-brew-stack">
                  <BrewInstallPill />
                  <small className="release-brew-upgrade">
                    Upgrade anytime with <code>{BREW_UPGRADE_COMMAND}</code>
                  </small>
                </div>
              </article>
            </div>

            <details className="release-first-launch">
              <summary>
                First launch on macOS (allow ad-hoc signed app once)
              </summary>
              <div className="release-first-launch-body">
                <p>
                  Because Bondex Buddy is independently built and not yet
                  notarized by Apple, macOS asks you to approve it once on first
                  launch: open{' '}
                  <strong>System Settings → Privacy &amp; Security</strong> and
                  click <strong>Open Anyway</strong>, or clear quarantine in
                  Terminal:
                </p>
                <BrewInstallPill
                  compact
                  displayCommand={QUARANTINE_COMMAND}
                  copyCommand={QUARANTINE_COMMAND}
                  ariaLabel="Copy macOS quarantine removal command"
                />
              </div>
            </details>
          </div>
        </section>
      </main>
      <footer className="field-footer">
        <Brand />
        <div>
          <span className="field-footer-version">{RELEASE_TAG}</span>
          <a href={repository + '/blob/develop/PRIVACY.md'}>Privacy</a>
          <a href={repository}>GitHub</a>
          <a href="#main-content">Back to top</a>
        </div>
      </footer>
    </FieldBackground>
  );
}
