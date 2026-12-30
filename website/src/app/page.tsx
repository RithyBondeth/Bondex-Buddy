import Image from 'next/image';
import { FieldBackground } from '@/components/field-background';
import { CompanionHero } from '@/components/companion-hero';
import { FocusPlayground } from '@/components/focus-playground';
import { MotionToggle } from '@/components/motion-preferences';
import { Reveal } from '@/components/ui/reveal';
import { PocketGuide } from '@/components/pocket-guide';
import { repository } from '@/lib/companions';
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

function releaseDownloads() {
  return [
    ['macOS (Apple Silicon)', process.env.BONDEX_MACOS_ARM64_DOWNLOAD_URL],
    ['macOS (Intel)', process.env.BONDEX_MACOS_INTEL_DOWNLOAD_URL],
    ['Windows', process.env.BONDEX_WINDOWS_DOWNLOAD_URL],
  ].flatMap(([label, configured]) => {
    if (!label || !configured) return [];
    try {
      const url = new URL(configured);
      return url.protocol === 'https:' && !url.username && !url.password
        ? [{ label, href: url.href }]
        : [];
    } catch {
      return [];
    }
  });
}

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
  const downloads = releaseDownloads();
  const releaseLabel = downloads.length
    ? 'Download Bondex Buddy'
    : 'View release status';
  return (
    <FieldBackground>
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
          <MotionToggle />
          <a className="button button-small" href="#get-the-app">
            {downloads.length ? 'Download' : 'Release status'}
          </a>
        </nav>
      </header>
      <main id="main-content">
        <CompanionHero releaseLabel={releaseLabel}>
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
          <div>
            <Image
              className="field-release-icon"
              src={blueJellyIcon}
              alt=""
              width={64}
              height={64}
              unoptimized
            />
            <p className="field-label">macOS + Windows · 100% Local</p>
            <h2 id="release-title">
              Bring a buddy <em>home.</em>
            </h2>
            <p>
              {downloads.length
                ? 'Choose the installer for your desktop.'
                : 'Public installers are in preparation. Follow releases on GitHub or build the desktop app from source.'}
            </p>
            <div className="field-release-actions">
              {downloads.map(({ label, href }) => (
                <a key={label} className="button button-primary" href={href}>
                  Download for {label}
                </a>
              ))}
              <a
                className={
                  downloads.length ? 'text-link' : 'button button-primary'
                }
                href={repository + '/releases'}
              >
                GitHub releases
              </a>
              <a
                className="text-link"
                href={repository + '/tree/develop#start-developing'}
              >
                Build from source
              </a>
            </div>
          </div>
        </section>
      </main>
      <footer className="field-footer">
        <Brand />
        <div>
          <a href={repository + '/blob/develop/PRIVACY.md'}>Privacy</a>
          <a href={repository}>GitHub</a>
          <a href="#main-content">Back to top</a>
        </div>
      </footer>
    </FieldBackground>
  );
}
