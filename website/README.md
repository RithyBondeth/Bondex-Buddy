# Bondex Buddy Website

The Next.js 16 landing page for Bondex Buddy, featuring live 60 fps interactive pixel habitats for Blue Jelly, Ember, Moon, Moss, and seven Avengers, real 2× Retina desktop app captures, an interactive focus timer, and direct macOS `.dmg` + Homebrew Cask downloads.

## Develop

Use Node.js 24+ and npm, matching the desktop project.

```sh
cd website
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000).

## Validate & Build

```sh
npm run check
npm test
npm run build
npm start
```

- `check` runs Next.js route typegen, TypeScript (`tsc --noEmit`), ESLint (`--max-warnings 0`), and Prettier.
- `test` runs unit tests for pet animation timelines, habitat selection state, and zero-config release/Homebrew Cask sync.
- `build` creates an optimized production build with static prerendering, AVIF/WebP image optimization, generated Open Graph / Twitter cards, `robots.txt`, `sitemap.xml`, and `manifest.webmanifest`.

## Deployment & Release Downloads

Deploy with root directory `website`, install command `npm ci`, and build command `npm run build`.

Zero configuration is required: the landing page automatically points to the latest GitHub Release (`Bondex.Buddy.dmg`) and the repository's Homebrew Cask tap (`Casks/bondex-buddy.rb`). Optional HTTPS build-time overrides remain supported if you want to customize installer URLs:

- `BONDEX_MACOS_ARM64_DOWNLOAD_URL`
- `BONDEX_MACOS_INTEL_DOWNLOAD_URL`
- `BONDEX_WINDOWS_DOWNLOAD_URL`

## Architecture

- `src/app/layout.tsx`, `opengraph-image.tsx`, `twitter-image.tsx`, `robots.ts`, `sitemap.ts`, `manifest.ts`: SEO metadata, social preview cards, crawler directives, and Web App Manifest.
- `src/app/page.tsx`: Server-rendered landing page with structured JSON-LD (`SoftwareApplication` + `FAQPage`), sticky header, Hero, Showcase, Pocket Guide, Focus Lab, Companion Guides, FAQ, and 2-option Download section.
- `src/components/companion-hero.tsx` & `companion-habitat.tsx`: Interactive 11-companion hero stage with hover/idle asset pre-warming, spring-driven dock indicator, and parallax scenery.
- `src/components/app-showcase.tsx`: Authentic 2× Retina desktop capture explorer, Live 60 fps Interaction Lab, 3-column uncropped Bento gallery, and keyboard-accessible Lightbox.
- `src/components/ui/use-pet-canvas.ts` & `src/lib/pet-renderer.ts`: Cached 60 fps pixel canvas engine with off-main-thread `img.decode()`, WeakMap sprite/rig caching, and zero per-frame `DOMMatrix` allocations.
- `src/components/brew-install-pill.tsx` & `src/lib/release.ts`: Real release URLs and one-paste Homebrew Cask copy pill (with Homebrew 7+ tap-trust compatibility).
