# Bondex Buddy asset provenance

The selected character is Ember fox. The original reference and four mood source illustrations were generated with OpenAI's built-in Imagegen during this project's design work. Runtime rendering samples them onto the shared pixel grid/palette; source PNGs are preserved. The mood prompts and reference relationship are recorded in `assets/pets/ember-fox/artwork/prompts.json` in the source repository.

- Runtime character sources: `assets/pets/ember-fox/reference.png` and `assets/pets/ember-fox/artwork/{working,sleeping,tea-break,happy}.png`.
- Walking, running, and play source sheets were generated with OpenAI's built-in Image Gen on 2026-11-19 using the original Ember reference; running and play also use the walking sheet as an identity reference. The preserved RGBA sources are `assets/pets/ember-fox/artwork/{walk,run,play}-cycle-v1.png`, with exact prompts and provenance in the sibling `*-cycle-v1.prompt.md` files. Each 1254 × 1254 sheet contains eight poses in a 4 × 2 layout. Runtime crops them onto 48 × 48 frames with the existing 16-color palette and binary alpha. Walking uses a nominal 880 ms stride, running 560 ms, and the play/pounce sequence 1500 ms; desktop travel controls the walking/running paw rate.
- Blue Jelly is the Bondex Buddy brand mascot. Its platform icon and monochrome macOS menu bar template are original pixel artwork drawn on 16 × 16 and 18 × 18 grids. Source artwork is in `assets/brand/`, and Tauri exports are in `src-tauri/icons/`. The website uses the 32 × 32 export in `website/src/app/icon.png` and the stacked Pixelify Sans wordmark in `website/src/app/brand-logo.png`.
- Blue Jelly’s desktop and website companion sprite is a 64 × 64 export of the original pixel artwork and lives in `website/public/pets/blue-jelly.png`. The desktop pocket uses Ember’s original fox portrait from `assets/pets/ember-fox/portrait.png`.
- Shelf, plant, lantern, wardrobe cues, and particles are drawn by the project's Canvas code. Calm motion uses integer pixel row bands; roaming and play use the generated animation frames. Rendering does not alter the source PNGs.
- Rain and chimes are synthesized locally by the project's Web Audio code. No third-party recorded audio is bundled.
- The app bundles Pixelify Sans via Fontsource under the SIL Open Font License 1.1. The dependency inventory includes its license text. Body text uses operating-system fonts.

The generated notices inventory covers third-party software dependencies, not a license grant for this project's code or generated artwork. The owner has not selected a project license. Final character, cosmetic, motion, and sound approval remain tracked in the roadmap.

The Claude Code indicator uses Anthropic’s [Clawd still artwork](https://claude.ai/images/clawd/core/Clawd-Still.png), cropped to its transparent bounds and scaled to its original pixel grid. The other agent portraits are Bondex Buddy artwork. The working animation moves the portrait as a whole.
