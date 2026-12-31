# Bondex Buddy

A quiet, pixel-art desktop companion for macOS and Windows, based on the project plan in `docs/`.

**Website:** [bondex-buddy.vercel.app](https://bondex-buddy.vercel.app) · **Download:** [Latest macOS Release (`v0.2.1`)](https://github.com/RithyBondeth/Bondex-Buddy/releases/latest)

## Install (macOS Apple Silicon)

### Homebrew Cask

```sh
brew tap rithybondeth/bondex-buddy https://github.com/RithyBondeth/Bondex-Buddy
brew trust rithybondeth/bondex-buddy 2>/dev/null || true
brew install --cask rithybondeth/bondex-buddy/bondex-buddy
```

Upgrade anytime with `brew upgrade --cask bondex-buddy`.

### Manual Download

Download **`Bondex.Buddy.dmg`** from the [latest GitHub Release](https://github.com/RithyBondeth/Bondex-Buddy/releases/latest), open it, and drag **Bondex Buddy** into **Applications**.

> First launch: Bondex Buddy is ad-hoc signed (not yet Apple notarized). Approve it once in **System Settings → Privacy & Security → Open Anyway**, or run `xattr -dr com.apple.quarantine "/Applications/Bondex Buddy.app"`.

<!-- product-images:start -->

## Product preview

<p align="center">
  <img src="docs/product-images/hero.png" alt="Bondex Buddy — A little life on your desk." width="100%">
</p>

<table>
<tr>
  <td width="33%"><img src="docs/product-images/feature-01.png" alt="Meet your desk spirits. — Switch between Blue Jelly, Ember, Moon, Moss, and seven Avengers in their own pixel-art habitats." width="100%"></td>
  <td width="33%"><img src="docs/product-images/feature-02.png" alt="Small pocket. Useful tools. — Focus sessions, tasks, clipboard clips, temporary file drops, and agent handoffs in one quiet window." width="100%"></td>
  <td width="33%"><img src="docs/product-images/feature-03.png" alt="Find your focus rhythm. — Local-first focus, break, and rest timers with gentle water-break reminders." width="100%"></td>
</tr>
</table>

<!-- product-images:end -->

## Current stage

Phases 1–4 and the Ember fox desktop-polish follow-up are merged into `develop` through [PR #6](https://github.com/RithyBondeth/Bondex-Buddy/pull/6). Artwork and the native acceptance fixture are merged through [PR #7](https://github.com/RithyBondeth/Bondex-Buddy/pull/7); both macOS Intel and Windows CI passed. Native GUI acceptance remains separate from those automated checks.

The motion work is merged through [PR #8](https://github.com/RithyBondeth/Bondex-Buddy/pull/8), with macOS and Windows CI passing. Release notices are merged through [PR #9](https://github.com/RithyBondeth/Bondex-Buddy/pull/9), with macOS and Windows CI passing. The single-instance follow-up adds single-instance startup protection and macOS reopen handling. Relaunch requests restore the existing habitat and its in-memory session.

See the [roadmap](docs/roadmap.md) and [release guide](docs/release.md) for packaging and native acceptance status.

## Requirements

- Node.js 24+ and npm (`nvm use` selects Node 24 from `.nvmrc`).
- Rust stable installed through [rustup](https://rustup.rs/).
- macOS: Xcode Command Line Tools (`xcode-select --install`).
- Windows: Visual Studio Build Tools with **Desktop development with C++**, Windows SDK, and Microsoft Edge WebView2 Runtime.

See [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for platform setup. Build each desktop package on its target OS.

## Start developing

```sh
npm ci
npm run desktop:dev
```

For the Canvas preview in a browser, run `npm run dev`. Open `/motion-review.html` on that server to review all five animations and preview cosmetics without altering saved progress. Native placement, transparency, tray, idle observation, and click-through must be checked in the Tauri app. Use the menu bar/system tray icon to **Show spirit**, **Hide spirit**, **Reset to bottom right**, **Move to next display**, or **Quit Bondex Buddy**. On macOS, click the Bondex Buddy menu bar icon and choose **Settings…** for pet preferences, clipboard capture, agent connections, and launch at login.

Open **Settings → Companion → Desktop companion** to choose Blue Jelly, Ember, Moon, Moss, or one of the seven Avengers. Each has a themed pocket and a signature ability. Play it from the Focus tab or press **P** with the desktop pet focused. Your companion and playful roaming preferences are saved on this device. Switching companions keeps the current focus session, tasks, and progress.

Click your companion or press **Enter** while it has keyboard focus to open the pocket. The **Focus** tab holds the timer and reset control. Choose a preset or enter your own focus and break lengths in **Settings → Companion → Focus timer**. Changes apply to the next session. A completed focus session starts its break automatically. Active and paused timers resume after reopening the app. Reset cancels the current timer.

Open **Tasks** in the Focus tab to add a to-do. Choose **Focus** beside it to attach the next session to that task. **Today** shows the current local day’s completed focus sessions by task. Check off work when it’s done, and open **Completed** to restore or remove it. Tasks and totals are saved on this device.

- Choose **Task** beside a clip to turn its text into a to-do.
- Choose **Remind** beside a task and set a date and time. When Ember shows the reminder, click the pet to snooze it for 10 minutes or dismiss it.
- Open **Handoffs** in Agents to see recent responses and requests for input. Use the session shortcut on the card to return to the provider.

Drop files from Finder or File Explorer onto Ember or the open thought bubble. Open **Files** to drag a copy back out, keep it for **+24h**, or remove it. Temporary copies expire after 24 hours by default.

Set a **Water breaks** interval or try **Preview water walk** in menu bar Settings. Ember walks with a pixel droplet, stops to offer a water break, then returns to its starting spot. Click Ember during the visit for **Drank water**, **Snooze 10m**, or **Skip**. Scheduled visits wait for a running focus session to reach its break. With reduced motion, Ember offers the reminder in place.

Sound starts muted on each launch. Turn it on in **Settings → Companion** for quiet rain and gentle chimes. Hidden habitats suspend audio and animation. The OS reduced-motion preference disables the animation loop and floating particles while keeping state changes and timer controls functional.

## Commands

| Command                                                                                   | Purpose                                     |
| ----------------------------------------------------------------------------------------- | ------------------------------------------- |
| `npm run desktop:dev`                                                                     | Run the native app with frontend hot reload |
| `npm run dev`                                                                             | Run the frontend development server         |
| `npm run check`                                                                           | Check TypeScript, lint, and formatting      |
| `npm test`                                                                                | Run deterministic engine and timer tests    |
| `npm run build`                                                                           | Build frontend assets into `dist/`          |
| `npm run format`                                                                          | Format frontend files and documentation     |
| `npm run desktop:build`                                                                   | Build the desktop app and native bundle     |
| `cargo check --locked --manifest-path src-tauri/Cargo.toml`                               | Check Rust code and dependencies            |
| `cargo test --locked --manifest-path src-tauri/Cargo.toml`                                | Test hit-mask coordinates and docking       |
| `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`                               | Check Rust formatting                       |
| `cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | Lint Rust code                              |

The first native build downloads and compiles the Rust dependencies and takes longer than later builds. Commit both `package-lock.json` and `src-tauri/Cargo.lock` for reproducible dependency resolution. Dependency notices are bundled automatically; run `npm run notices:generate` after changing dependencies and use `npm run notices:check` to verify freshness. Signing, notarization, and release distribution remain open.

## Folder structure

The Next.js landing page lives in [`website/`](website/README.md) as a separate npm package. To start it, run `cd website`, `npm ci`, and `npm run dev`. It includes interactive habitats and a browser timer that remembers your preferred companion and timer preset.

```text
assets/                    Runtime assets and preserved source artwork
  pets/                    Sprite sheets and animation metadata
  decor/                   Habitat, outfits, and props
  audio/                   Ambient loops and interaction sounds
docs/
  architecture/            Stack decisions and layer boundaries
  design/                  Pixel-art rules and concept references
  roadmap.md               Milestones and acceptance checks
  *.pdf                    Original project plan
src/
  app/                     Startup and application wiring
  engine/                  Mood, timer, and progression logic
  rendering/               Canvas renderer, palette, animation, particles
  platform/                Typed desktop startup adapters
  styles/                  Shared styles and pixel rendering rules
  testing/                 Optional native acceptance surface
src-tauri/
  capabilities/            Explicit frontend permissions
  icons/                   Bondex Buddy app and menu bar icons
  src/                     Native Rust entry points and OS integration
website/                   Independent Next.js landing page package
```

## Development rules

- Use TypeScript for the frontend and Rust for native integration.
- Keep the engine independent of UI and OS APIs.
- Use pixel art consistently; disable image smoothing and scale sprites by whole numbers.
- Keep access permissions narrow and add them when a feature needs them.
- Never record keystroke contents, screenshots, or user activity history. Future activity observation should expose only active/idle signals.
- Keep data local. No accounts, analytics, cloud storage, or external APIs are needed for the planned app.
- Add focused behavior tests when implementing the engine and timer. Use manual desktop checks for transparency, placement, tray, and click-through behavior.

Read the [architecture](docs/architecture/overview.md), [art direction](docs/design/art-direction.md), and [roadmap](docs/roadmap.md) for the next implementation and acceptance steps.
