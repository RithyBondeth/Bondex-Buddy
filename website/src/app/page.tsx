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
    'How do I choose a companion?',
    'Open Settings → Companion → Desktop companion. Choose Blue Jelly, Ember, Moon, Moss, or one of seven Avengers. Your timer, tasks, and progress carry over when you switch.',
  ],
  [
    'Can my pet stay still?',
    'Turn off Playful roaming in Companion settings to park your pet. Roaming also pauses during focus sessions. The desktop app follows your system’s reduced-motion preference, and sound starts muted.',
  ],
  [
    'What stays on my device?',
    'Tasks, companion preferences, progress, and captured clipboard history live on your device. Clipboard capture is optional. The File Pouch stores temporary local copies, which expire after 24 hours by default.',
  ],
  [
    'How do water breaks work?',
    'Choose a reminder interval in Companion settings. Your pet visits with a water droplet when a break is due. Open its pocket to mark a drink, snooze for ten minutes, or skip the reminder.',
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
            <a href="#companions">Companions</a>
            <a href="#desktop-tools">Pocket tools</a>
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
              <p className="field-label">The pocket</p>
              <h2 id="toolkit-title">
                Small window.
                <br />
                <em>Useful things.</em>
              </h2>
              <p>
                Click your desktop pet or press Enter while it has focus. Four
                tabs keep everyday tools within reach. Explore each one here.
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
                and changes pose for a break. In the desktop app, you can attach
                the session to a task and keep a count of completed rounds.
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
            <p className="field-label">macOS + Windows</p>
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
