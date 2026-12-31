import idleUrl from '../../assets/pets/ember-fox/reference.png';
import workingUrl from '../../assets/pets/ember-fox/artwork/working.png';
import sleepingUrl from '../../assets/pets/ember-fox/artwork/sleeping.png';
import teaUrl from '../../assets/pets/ember-fox/artwork/tea-break.png';
import happyUrl from '../../assets/pets/ember-fox/artwork/happy.png';
import { normalizeFoxPixels } from './palette';
import {
  anchorOffset,
  motionAt,
  spriteBands,
  type MotionFrame,
} from './motion';
import type { Mood } from '../engine/spirit';
import { isCompanion, type CompanionId } from '../engine/companions';
import { companionArt } from './companion-art';
import {
  HERO_BASELINE,
  HERO_GRID,
  isHero,
} from '../../website/shared/hero-motion';
import type { Decor, Outfit } from '../engine/progress';
import {
  abilityPose,
  trickPose,
  placeBody,
  type AbilityPose,
} from '../../website/shared/abilities';
import { createHeroRig } from '../../website/shared/hero-rig';
import {
  drawAbility,
  drawAmbientEffects,
  drawTrick,
} from '../../website/shared/ability-effects';
import {
  createPetRenderer,
  PET_RESOLUTION,
  type SpiritRenderExtras,
} from '../../website/src/lib/pet-renderer';
import {
  petPose,
  type DeskSpiritId,
  type PetPose,
} from '../../website/src/lib/pet-animation';
import { drawParticles } from './particles';
import { lifeAt, type LifeFrame } from './life';
import {
  playPose,
  spriteForPlay,
  loadPlayFrames,
  type PetPlay,
} from './playful';
import {
  PetActionController,
  type PetActionFrame,
  type PointerAttention,
} from './pet-actions';

type SpriteSpirit = Exclude<DeskSpiritId, 'ember'>;
type SpiritFrame = {
  id: SpriteSpirit;
  paint: NonNullable<ReturnType<typeof createPetRenderer>>;
  pose: PetPose;
  extras: SpiritRenderExtras;
};
const spiritAnchors = {
  moon: { feet: 34, hat: -29, scarf: -12 },
  moss: { feet: 35, hat: -25, scarf: -12 },
  'blue-jelly': { feet: 38, hat: -34, scarf: -17 },
} satisfies Record<SpriteSpirit, { feet: number; hat: number; scarf: number }>;

/** Crop transparent padding at render time; source artwork stays untouched. */
function opaqueBounds(
  image: HTMLImageElement,
): [number, number, number, number] {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const source = document.createElement('canvas');
  source.width = width;
  source.height = height;
  const context = source.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas is unavailable.');
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4 + 3;
    for (let x = 0; x < width; x++) {
      if (data[rowOffset + x * 4]! < 128) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < left) throw new Error('The fox artwork is empty.');
  return [left, top, right - left + 1, bottom - top + 1];
}

export interface HabitatRendererOptions {
  onBliss?: () => void;
}

export async function createHabitatRenderer(
  canvas: HTMLCanvasElement,
  options: HabitatRendererOptions = {},
): Promise<{
  replayAbility: () => void;
  replayTrick: () => void;
  triggerHeadPat: () => void;
  triggerAlert: () => void;
  setDragging: (dragging: boolean, tilt?: number) => void;
  setCatchReady: (ready: boolean) => void;
  setPointer: (attention: PointerAttention | null) => void;
  setAttention: (horizontal: number | null) => void;
  getStatusLabel: () => string | null;
  draw: (
    mood: Mood,
    elapsedMs?: number,
    reduced?: boolean,
    appearance?: {
      decor: Decor;
      night: boolean;
      outfit?: Outfit;
      companion?: CompanionId;
      play?: PetPlay;
    },
  ) => number[];
}> {
  const output = canvas.getContext('2d');
  if (!output) throw new Error('Canvas is unavailable.');

  // Reusable offscreen layers: zero per-frame DOM canvas allocations during 60fps animations.
  const bodyCanvas = document.createElement('canvas');
  bodyCanvas.width = canvas.width;
  bodyCanvas.height = canvas.height;
  const bodyContext = bodyCanvas.getContext('2d', { willReadFrequently: true });
  if (!bodyContext) throw new Error('Canvas is unavailable.');
  bodyContext.imageSmoothingEnabled = false;

  const petLayer = document.createElement('canvas');
  petLayer.width = canvas.width;
  petLayer.height = canvas.height;
  const petContext = petLayer.getContext('2d');
  if (!petContext) throw new Error('Canvas is unavailable.');
  petContext.imageSmoothingEnabled = false;

  const petScale = 0.6;
  const baseline = 94;
  const petWidth = Math.round(petLayer.width * petScale);
  const petHeight = Math.round(petLayer.height * petScale);
  const petLeft = Math.round((petLayer.width - petWidth) / 2);
  const petTop = baseline - Math.round(baseline * petScale);

  const sources: Record<Mood, string> = {
    Idle: idleUrl,
    Working: workingUrl,
    Sleeping: sleepingUrl,
    TeaBreak: teaUrl,
    Happy: happyUrl,
  };
  const sprites = new Map<Mood, HTMLCanvasElement>();
  await Promise.all(
    Object.entries(sources).map(async ([mood, url]) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const bounds = opaqueBounds(image);
      const ratio = 48 / Math.max(bounds[2], bounds[3]);
      const sprite = document.createElement('canvas');
      sprite.width = Math.round(bounds[2] * ratio);
      sprite.height = Math.round(bounds[3] * ratio);
      const pixels = sprite.getContext('2d', { willReadFrequently: true });
      if (!pixels) throw new Error('Canvas is unavailable.');
      pixels.imageSmoothingEnabled = false;
      pixels.drawImage(image, ...bounds, 0, 0, sprite.width, sprite.height);
      const frame = pixels.getImageData(0, 0, sprite.width, sprite.height);
      normalizeFoxPixels(frame.data);
      pixels.putImageData(frame, 0, 0);
      sprites.set(mood as Mood, sprite);
    }),
  );

  const heroRigs = new Map<CompanionId, ReturnType<typeof createHeroRig>>();
  const spiritPets = new Map<SpriteSpirit, SpiritFrame['paint']>();
  const spiritSprite = document.createElement('canvas');
  spiritSprite.width = spiritSprite.height = PET_RESOLUTION;
  const spiritPen = spiritSprite.getContext('2d')!;
  spiritPen.imageSmoothingEnabled = false;

  const [playFrames] = await Promise.all([
    loadPlayFrames(),
    Promise.all(
      Object.entries(companionArt).map(async ([id, url]) => {
        if (!isCompanion(id) || id === 'ember') return;
        const image = new Image();
        image.src = url;
        await image.decode();
        if (isHero(id)) {
          heroRigs.set(id, createHeroRig(id, image));
        } else {
          const paint = createPetRenderer(image, id, 'idle');
          if (!paint) throw new Error('Canvas is unavailable.');
          spiritPets.set(id, paint);
        }
      }),
    ),
  ]);

  const rigs = new Map<string, HTMLCanvasElement>();
  const rigFor = (
    source: HTMLCanvasElement,
    mood: Mood,
    life: LifeFrame,
    happyEyes: boolean,
  ) => {
    if (mood === 'Sleeping' || mood === 'TeaBreak') return source;
    const key = `${mood}:${life.blink}:${life.ear}:${life.tail}:${life.look}:${happyEyes ? 1 : 0}`;
    const cached = rigs.get(key);
    if (cached) return cached;
    const rig = document.createElement('canvas');
    rig.width = source.width + 4;
    rig.height = source.height;
    const ctx = rig.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const headEnd = Math.floor(source.height * 0.58);
    const earEnd = Math.floor(source.height * 0.2);
    const tailStart = Math.floor(source.height * 0.8);
    // Move connected rows rather than rotating the raster and softening its pixels.
    for (let y = 0; y < source.height; y++) {
      const tailWeight = Math.max(
        0,
        (y - tailStart) / (source.height - tailStart),
      );
      const dx = y < headEnd ? life.look : Math.round(life.tail * tailWeight);
      if (y < earEnd) {
        const split = Math.floor(source.width / 2);
        ctx.drawImage(source, 0, y, split, 1, 2 + dx, y, split, 1);
        ctx.drawImage(
          source,
          split,
          y,
          source.width - split,
          1,
          split + 2 + dx,
          y + life.ear,
          source.width - split,
          1,
        );
      } else {
        ctx.drawImage(
          source,
          0,
          y,
          source.width,
          1,
          2 + dx,
          y,
          source.width,
          1,
        );
      }
    }
    if (mood === 'Idle') {
      const eyeY = Math.round(source.height * 0.35);
      for (const fraction of [0.28, 0.65]) {
        const eyeX = 2 + Math.round(source.width * fraction) + life.look;
        ctx.fillStyle = '#d77641';
        ctx.fillRect(eyeX - 1, eyeY, 5, 3);
        if (happyEyes) {
          // Warm happy curved eyes (^ ^) when petted or delighted!
          ctx.fillStyle = '#372018';
          ctx.fillRect(eyeX, eyeY + 1, 1, 1);
          ctx.fillRect(eyeX + 1, eyeY, 1, 1);
          ctx.fillRect(eyeX + 2, eyeY + 1, 1, 1);
        } else {
          ctx.fillStyle = '#372018';
          ctx.fillRect(
            eyeX,
            eyeY + (life.blink ? 1 : 0),
            3,
            life.blink ? 1 : 3,
          );
          if (!life.blink) {
            ctx.fillStyle = '#ffe4be';
            ctx.fillRect(eyeX, eyeY, 1, 1);
          }
        }
      }
    } else if (life.blink && mood === 'Working') {
      const eyeY = Math.round(source.height * 0.35);
      ctx.fillStyle = '#d77641';
      for (const fraction of [0.28, 0.65])
        ctx.fillRect(2 + Math.round(source.width * fraction), eyeY, 3, 1);
    }
    if (rigs.size >= 140) rigs.delete(rigs.keys().next().value!);
    rigs.set(key, rig);
    return rig;
  };

  const runners = new Map<string, HTMLCanvasElement>();
  const maskCache = new Map<string, { mask: number[]; signature: number }>();
  const controller = new PetActionController(options.onBliss);
  let lastStatusLabel: string | null = null;
  let lastPaintKey = '';
  let lastMask: number[] = [];

  const drawDecor = (
    context: CanvasRenderingContext2D,
    decor: Decor,
    free: boolean,
  ) => {
    if (free) return;
    if (decor === 'plant') {
      context.fillStyle = '#77513c';
      context.fillRect(23, 86, 12, 8);
      context.fillStyle = '#b98963';
      context.fillRect(24, 87, 10, 2);
      context.fillStyle = '#638260';
      context.fillRect(28, 77, 2, 10);
      context.fillRect(23, 79, 6, 3);
      context.fillRect(30, 76, 5, 3);
    } else if (decor === 'lantern') {
      context.fillStyle = '#77513c';
      context.fillRect(24, 80, 11, 14);
      context.fillRect(27, 77, 5, 3);
      context.fillStyle = '#edc574';
      context.fillRect(26, 82, 7, 9);
    }
  };

  const drawMoodProp = (
    context: CanvasRenderingContext2D,
    mood: Mood,
    centerX: number,
    baseY: number,
    isEmber: boolean,
  ) => {
    if (isEmber) return;
    if (mood === 'Working') {
      const deskY = baseY - 8;
      context.fillStyle = '#594435';
      context.fillRect(centerX - 5, deskY, 10, 4);
      context.fillStyle = '#e8d1b2';
      context.fillRect(centerX - 4, deskY, 8, 2);
      context.fillStyle = '#aa866b';
      context.fillRect(centerX, deskY, 1, 2);
    } else if (mood === 'TeaBreak') {
      // Cozy pixel teacup beside spirits & heroes during TeaBreak.
      const cupX = centerX + 12;
      const cupY = baseY - 6;
      context.fillStyle = '#e8dfd1';
      context.fillRect(cupX, cupY, 5, 5);
      context.fillRect(cupX + 5, cupY + 1, 2, 2);
      context.fillStyle = '#a8744c';
      context.fillRect(cupX + 1, cupY + 1, 3, 1);
      context.fillStyle = '#b9afa0';
      context.fillRect(cupX, cupY + 5, 6, 1);
    }
  };

  const paintBody = (
    id: CompanionId,
    mood: Mood,
    elapsed: number,
    reduced: boolean,
    motion: MotionFrame,
    decor: Decor,
    outfit: Outfit,
    life: LifeFrame,
    play: ReturnType<typeof playPose>,
    action: PetActionFrame,
    acting?: AbilityPose,
    spirit?: SpiritFrame,
  ) => {
    const context = bodyContext;
    context.clearRect(0, 0, bodyCanvas.width, bodyCanvas.height);
    context.imageSmoothingEnabled = false;

    const isHeroPet = isHero(id);
    const totalLift =
      (acting?.lift ?? 0) +
      action.lift +
      (spirit ? (spirit.pose.lift * 36) / PET_RESOLUTION : motion.lift);

    // Dynamic ground shadow narrows smoothly as the pet lifts off the floor.
    const shadowWidth = isHeroPet ? 15 : 19;
    const shadow = Math.max(
      4,
      Math.round(shadowWidth - Math.min(totalLift, 14) * 0.55),
    );
    context.fillStyle =
      id === 'blue-jelly' ? '#18344d' : isHeroPet ? '#42313b' : '#4d3025';
    if (play.grip < 0.5 && !action.dragging) {
      context.fillRect(
        Math.round((canvas.width - shadow) / 2 + action.lean),
        baseline - 1,
        shadow,
        1,
      );
    }

    context.save();
    // Clip cleanly to row 96 so hit-masks never leak below the baseline margin.
    context.beginPath();
    context.rect(0, 0, canvas.width, 97);
    context.clip();

    // Wall climb tilt (Blue Jelly floats gracefully upright instead of tipping flat on walls!).
    if (play.wall && !acting && id !== 'blue-jelly') {
      const pivotY = baseline - 14;
      context.translate(canvas.width / 2, pivotY);
      const angle = isHeroPet
        ? id === 'iron-man'
          ? 6 * play.facing
          : 12 + play.smoothStride * 0.8
        : play.wall === -1
          ? -37 + play.smoothStride
          : -58 + play.smoothStride;
      context.rotate((angle * play.grip * play.facing * Math.PI) / 180);
      context.translate(-canvas.width / 2, -pivotY);
    }

    // Apply smooth stationary interaction transform (lean, lift, drag tilt, squish).
    if (
      !reduced &&
      !acting &&
      (Math.abs(action.lean) > 0.05 ||
        action.lift > 0.05 ||
        Math.abs(action.dragTilt) > 0.1 ||
        Math.abs(action.squish - 1) > 0.003)
    ) {
      context.translate(canvas.width / 2 + action.lean, baseline - action.lift);
      if (Math.abs(action.dragTilt) > 0.1) {
        context.rotate((action.dragTilt * Math.PI) / 180);
      }
      if (Math.abs(action.squish - 1) > 0.003 && !isHeroPet && !spirit) {
        context.scale(1 / Math.sqrt(action.squish), action.squish);
      }
      context.translate(-canvas.width / 2, -baseline);
    }

    if (acting) {
      placeBody(context, acting, canvas.width / 2, baseline, 1, play.facing);
    }

    if (isHeroPet) {
      const left = Math.floor((canvas.width - HERO_GRID) / 2);
      const top = baseline - HERO_BASELINE;
      const rig = heroRigs.get(id);
      const useGait =
        play.free &&
        (play.wall !== 0 || (play.frame >= 0 && play.sheet !== 'play'));
      const rigT = action.abilityT ?? 0;
      if (rig) {
        rig(context, rigT, left, top, HERO_GRID, play.facing, {
          stride: useGait ? play.smoothStride : 0,
          wall: useGait ? play.grip : 0,
          running: useGait && play.sheet === 'run',
          elapsed,
          lookX: action.gazeX,
          lookY: action.gazeY,
          happy: action.happy,
          sleeping: mood === 'Sleeping' && !play.free,
          working: mood === 'Working' && !play.free,
          dragging: action.dragging,
          trickT: action.trickT ?? undefined,
          squish: acting ? 1 : action.squish,
          reduced,
        });
      }
      const center = left + HERO_GRID / 2;
      const headOffset = Math.round(action.gazeX) * play.facing;
      const headY = top + (mood === 'Sleeping' && !play.free ? 2 : 0);
      if (mood !== 'Sleeping' && outfit === 'beanie') {
        context.fillStyle = '#708b9a';
        context.fillRect(center - 8 + headOffset, headY + 3, 16, 3);
        context.fillRect(center - 6 + headOffset, headY + 1, 12, 2);
      } else if (mood !== 'Sleeping' && outfit === 'scarf') {
        context.fillStyle = '#c67557';
        context.fillRect(center - 6, top + 20, 12, 2);
      }
      if (!acting && !play.free && !action.dragging) {
        drawMoodProp(context, mood, center, baseline, false);
      }
    } else if (spirit) {
      spirit.paint(spiritPen, spirit.pose, undefined, spirit.extras);
      context.save();
      context.translate(canvas.width / 2, baseline);
      context.scale(play.facing, 1);
      const anchors = spiritAnchors[spirit.id];
      context.drawImage(spiritSprite, -18, -anchors.feet, 36, 36);
      const dy = (-spirit.pose.lift * 36) / PET_RESOLUTION;
      if (mood !== 'Sleeping' && outfit === 'beanie') {
        const hat = anchors.hat + dy;
        context.fillStyle = '#708b9a';
        context.fillRect(-7, hat, 13, 3);
        context.fillRect(-5, hat - 2, 9, 2);
      } else if (mood !== 'Sleeping' && outfit === 'scarf') {
        context.fillStyle = '#c67557';
        context.fillRect(-6, anchors.scarf + dy, 12, 2);
        context.fillRect(-4, anchors.scarf + 1 + dy, 3, 4);
      }
      context.restore();
      if (!acting && !play.free && !action.dragging) {
        drawMoodProp(
          context,
          mood,
          Math.round(canvas.width / 2),
          baseline,
          false,
        );
      }
    } else {
      const original = sprites.get(mood)!;
      const happyEyes =
        !reduced &&
        mood === 'Idle' &&
        (action.happy > 0.25 || action.petting > 0.2);
      let sprite = rigFor(original, mood, life, happyEyes);
      if (play.frame >= 0) {
        const key = `${play.sheet}:${play.frame}:${outfit}`;
        let runner = runners.get(key);
        if (!runner) {
          runner = spriteForPlay(play.frame, play.sheet, outfit, playFrames);
          runners.set(key, runner);
        }
        sprite = runner;
      }
      const x = Math.floor((110 - sprite.width) / 2);
      const y = baseline - sprite.height;
      petContext.clearRect(0, 0, petLayer.width, petLayer.height);
      petContext.save();
      petContext.translate(motion.x, -motion.lift);
      if (play.facing === -1) {
        petContext.translate(110, 0);
        petContext.scale(-1, 1);
      }
      for (const band of spriteBands(
        sprite.height,
        motion.pose,
        motion.breath,
      )) {
        petContext.drawImage(
          sprite,
          0,
          band.sourceY,
          sprite.width,
          band.sourceHeight,
          x,
          y + band.destinationY,
          sprite.width,
          band.destinationHeight,
        );
      }
      const head = anchorOffset(sprite.height, 0, motion.pose, motion.breath);
      const collar = anchorOffset(
        sprite.height,
        Math.min(sprite.height - 1, 76 - y),
        motion.pose,
        motion.breath,
      );
      petContext.translate(life.look, 0);
      if (play.frame < 0 && mood !== 'Sleeping' && outfit === 'beanie') {
        petContext.fillStyle = '#6c8390';
        petContext.fillRect(38, 49 + head, 31, 5);
        petContext.fillRect(42, 46 + head, 23, 4);
        petContext.fillRect(51, 43 + head, 5, 3);
        petContext.fillStyle = '#b9c6cb';
        petContext.fillRect(38, 53 + head, 31, 2);
      } else if (play.frame < 0 && mood !== 'Sleeping' && outfit === 'scarf') {
        petContext.fillStyle = '#b65e50';
        petContext.fillRect(42, 76 + collar, 23, 3);
        petContext.fillRect(43, 79 + collar, 5, 9);
      }
      petContext.restore();
      context.drawImage(petLayer, petLeft, petTop, petWidth, petHeight);
    }

    context.restore();
    drawDecor(context, decor, play.free);
  };

  const resolveMask = (maskKey: string): number[] => {
    const cached = maskCache.get(maskKey);
    if (cached) return cached.mask;
    const { data } = bodyContext.getImageData(
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const count = canvas.width * canvas.height;
    let signature = 2166136261;
    let mask: number[] = new Array<number>(count);
    for (let pixel = 0; pixel < count; pixel++) {
      if (data[pixel * 4 + 3]) {
        signature = Math.imul(signature ^ pixel, 16777619);
        mask[pixel] = 1;
      } else {
        mask[pixel] = 0;
      }
    }
    // Share identical silhouettes so color-only pose changes trigger zero native IPC.
    for (const existing of maskCache.values()) {
      if (
        signature === existing.signature &&
        mask.every((value, index) => value === existing.mask[index])
      ) {
        mask = existing.mask;
        break;
      }
    }
    if (maskCache.size >= 240) maskCache.delete(maskCache.keys().next().value!);
    maskCache.set(maskKey, { mask, signature });
    return mask;
  };

  return {
    replayAbility() {
      controller.triggerAbility(performance.now());
    },
    replayTrick() {
      controller.triggerTrick(performance.now());
    },
    triggerHeadPat() {
      controller.triggerHeadPat(performance.now());
    },
    triggerAlert() {
      controller.triggerAlert(performance.now());
    },
    setDragging(dragging, tilt = 0) {
      controller.setDragging(dragging, performance.now(), tilt);
    },
    setCatchReady(ready) {
      controller.setCatchReady(ready);
    },
    setPointer(attention) {
      controller.setPointer(attention, performance.now());
    },
    setAttention(horizontal) {
      if (horizontal === null || !Number.isFinite(horizontal)) {
        controller.setPointer(null, performance.now());
      } else {
        controller.setPointer(
          {
            x: Math.max(-1, Math.min(1, horizontal)),
            y: 0,
            inside: true,
            near: true,
          },
          performance.now(),
        );
      }
    },
    getStatusLabel() {
      return lastStatusLabel;
    },
    draw(
      mood,
      elapsedMs = 0,
      reduced = false,
      appearance = { decor: 'none', night: false },
    ) {
      const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
      const now = performance.now();
      const id = appearance.companion ?? 'ember';
      const outfit = appearance.outfit ?? 'none';
      const play = playPose(appearance.play, reduced);
      const displayMood: Mood = play.free ? 'Idle' : mood;
      const excursion = play.free ? appearance.play : undefined;

      const action = controller.step(now, {
        companion: id,
        mood: displayMood,
        elapsedMs: elapsed,
        roaming: play.free,
        pounceAgeMs:
          excursion?.action === 'pounce' ? excursion.elapsedMs : null,
        reduced,
      });
      lastStatusLabel = action.statusLabel;

      const motion =
        play.frame >= 0
          ? { pose: 'rest' as const, x: 0, lift: play.lift, breath: 0 }
          : motionAt(displayMood, elapsed, reduced);
      const life =
        play.frame >= 0
          ? { blink: false, ear: 0, tail: 0, look: 0 }
          : { ...lifeAt(displayMood, elapsed, reduced) };

      if (!reduced && displayMood === 'Idle' && play.frame < 0) {
        if (action.proximity > 0.08 || Math.abs(action.gazeX) > 0.1) {
          life.look = Math.round(action.gazeX);
        }
        // Happy faster tail-wag & ear perk during petting or approach!
        if (action.petting > 0.15 || action.happy > 0.25) {
          life.tail = Math.round(Math.sin(elapsed / 95) * 2);
        }
        if (action.perkAge >= 0 && action.perkAge < 220) {
          life.ear = -1;
        }
      }

      const activeAbilityT = action.abilityT;
      const activeTrickT = activeAbilityT === null ? action.trickT : null;
      const acting =
        activeAbilityT !== null
          ? abilityPose(id, activeAbilityT)
          : activeTrickT !== null
            ? trickPose(id, activeTrickT)
            : undefined;

      let spirit: SpiritFrame | undefined;
      if (id !== 'ember' && !isHero(id)) {
        const paint = spiritPets.get(id)!;
        const petMood =
          displayMood === 'Sleeping'
            ? 'sleeping'
            : displayMood === 'Working'
              ? 'working'
              : displayMood === 'TeaBreak'
                ? 'break'
                : 'idle';
        const pose = petPose({
          kind: id,
          mood: petMood,
          elapsed,
          curious: action.proximity > 0.1,
          look: action.gazeX,
          reduced,
        });
        pose.eyes = Math.round(pose.eyes * 5) / 5;
        if (!reduced && action.happy > 0.25 && petMood !== 'sleeping') {
          pose.happy = true;
        }
        if (excursion?.action === 'walk' || excursion?.action === 'run') {
          const running = excursion.action === 'run';
          if (id === 'moss') {
            pose.lift = Math.max(0, play.smoothStride) * (running ? 3.2 : 2.1);
            pose.inhale = Math.min(0, Math.round(play.smoothStride * 0.6));
          } else if (id === 'blue-jelly') {
            pose.lift += Math.abs(play.smoothStride) * (running ? 1.6 : 0.85);
          } else {
            pose.lift = Math.abs(play.smoothStride) * (running ? 1.15 : 0.6);
            pose.inhale = Math.round(play.smoothStride / 3);
          }
          pose.lean = Math.round(play.smoothStride / 2);
        } else if (play.wall) {
          pose.lift =
            Math.abs(play.smoothStride) * (id === 'blue-jelly' ? 1.3 : 1);
          pose.lean =
            id === 'blue-jelly'
              ? Math.round(play.smoothStride * 0.4)
              : Math.round(play.smoothStride);
          pose.inhale = Math.round(play.smoothStride / 2);
        } else if (excursion?.action === 'hide') {
          pose.inhale = -4;
        }

        const earPulse =
          !reduced &&
          petMood !== 'sleeping' &&
          (elapsed % 6800 < 220 ||
            (action.perkAge >= 0 && action.perkAge < 260))
            ? 2
            : 0;
        const tailBoost = action.petting > 0.15 ? 2.1 : 1;
        const tailWave =
          !reduced && petMood !== 'sleeping'
            ? Math.sin(elapsed / (520 / tailBoost)) * (2.6 + action.happy * 1.4)
            : 0;
        const glow =
          activeAbilityT !== null
            ? 0.9
            : activeTrickT !== null
              ? 0.65
              : action.happy > 0.2
                ? 0.55
                : petMood === 'working'
                  ? 0.28
                  : 0.12;
        spirit = {
          id,
          paint,
          pose,
          extras: {
            elapsed,
            squish: acting ? 1 : action.squish,
            lookY: action.gazeY,
            earTwitch: earPulse,
            tailWave,
            blush: Math.max(action.petting, action.happy * 0.8),
            glow,
            reduced,
          },
        };
      }

      // Quantized silhouette key so identical silhouettes reuse their exact hit-mask without IPC churn.
      const actBucket =
        activeAbilityT !== null
          ? `a:${Math.floor(activeAbilityT * 24)}`
          : activeTrickT !== null
            ? `t:${Math.floor(activeTrickT * 18)}`
            : 'n';
      const dynBucket = reduced
        ? 'r'
        : `${Math.round(action.lift)}:${Math.round(action.lean)}:${Math.round(action.squish * 10)}:${Math.round(action.dragTilt / 4)}:${action.dragging ? 1 : 0}`;
      const maskKey = isHero(id)
        ? `h:${id}:${displayMood}:${appearance.decor}:${outfit}:${play.facing}:${play.free}:${play.wall}:${play.grip}:${play.stride}:${play.sheet}:${Math.round(action.gazeX)}:${actBucket}:${dynBucket}`
        : spirit
          ? `s:${id}:${displayMood}:${appearance.decor}:${outfit}:${play.facing}:${play.free}:${play.wall}:${play.grip}:${Math.round(spirit.pose.lift)}:${spirit.pose.inhale}:${spirit.pose.lean}:${actBucket}:${dynBucket}`
          : `e:${displayMood}:${motion.pose}:${motion.x}:${motion.lift}:${motion.breath}:${appearance.decor}:${outfit}:${life.ear}:${life.tail}:${life.look}:${play.sheet}:${play.frame}:${play.facing}:${play.free}:${play.wall}:${play.grip}:${actBucket}:${dynBucket}`;

      const hasVfx =
        !reduced &&
        (displayMood === 'TeaBreak' ||
          displayMood === 'Sleeping' ||
          activeAbilityT !== null ||
          activeTrickT !== null ||
          action.petting > 0.16 ||
          (action.blissAge >= 0 && action.blissAge < 1100) ||
          (action.perkAge >= 0 && action.perkAge < 520) ||
          (action.startleAge >= 0 && action.startleAge < 600) ||
          (action.landingAge >= 0 && action.landingAge < 520) ||
          (action.alertAge >= 0 && action.alertAge < 900) ||
          action.catchReady ||
          (play.free &&
            (play.sheet === 'run' || (id === 'iron-man' && play.wall !== 0))));

      const paintKey =
        reduced || (!hasVfx && !play.free && !isHero(id) && !spirit)
          ? `${maskKey}:${life.blink}:${action.happy > 0.25 ? 1 : 0}:${appearance.night ? 1 : 0}`
          : `live:${now}:${elapsed}:${maskKey}`;

      if (paintKey !== lastPaintKey || !maskCache.has(maskKey)) {
        paintBody(
          id,
          displayMood,
          elapsed,
          reduced,
          motion,
          appearance.decor,
          outfit,
          life,
          play,
          action,
          acting,
          spirit,
        );
        lastMask = resolveMask(maskKey);

        output.clearRect(0, 0, canvas.width, canvas.height);
        output.imageSmoothingEnabled = false;

        if (!reduced && acting && activeAbilityT !== null) {
          drawAbility(
            output,
            id,
            activeAbilityT,
            acting,
            canvas.width / 2,
            baseline,
            1,
            play.facing,
            false,
            activeAbilityT,
          );
        } else if (!reduced && acting && activeTrickT !== null) {
          drawTrick(
            output,
            id,
            activeTrickT,
            acting,
            canvas.width / 2,
            baseline,
            1,
            play.facing,
            false,
            activeTrickT,
          );
        }

        output.drawImage(bodyCanvas, 0, 0);

        if (!reduced && acting && activeAbilityT !== null) {
          drawAbility(
            output,
            id,
            activeAbilityT,
            acting,
            canvas.width / 2,
            baseline,
            1,
            play.facing,
            true,
            activeAbilityT,
          );
        } else if (!reduced && acting && activeTrickT !== null) {
          drawTrick(
            output,
            id,
            activeTrickT,
            acting,
            canvas.width / 2,
            baseline,
            1,
            play.facing,
            true,
            activeTrickT,
          );
        }

        if (!reduced) {
          drawAmbientEffects(
            output,
            id,
            {
              elapsed,
              petting: action.petting,
              blissAge: action.blissAge,
              perkAge: action.perkAge,
              startleAge: action.startleAge,
              landingAge: action.landingAge,
              alertAge: action.alertAge,
              catchReady: action.catchReady,
              running: play.free && play.sheet === 'run',
              flying:
                id === 'iron-man' &&
                ((play.free && (play.sheet === 'run' || play.wall !== 0)) ||
                  action.dragging),
              dragging: action.dragging,
            },
            canvas.width / 2 + action.lean,
            baseline - action.lift,
            1,
            play.facing,
          );
        }

        if (
          !reduced &&
          (displayMood === 'TeaBreak' || displayMood === 'Sleeping')
        ) {
          drawParticles(output, displayMood, elapsed);
        }

        if (appearance.night) {
          output.save();
          output.globalCompositeOperation = 'source-atop';
          output.fillStyle = 'rgba(224, 158, 77, 0.12)';
          output.fillRect(0, 0, canvas.width, canvas.height);
          output.restore();
        }
        lastPaintKey = paintKey;
      }

      // Particles and decorative VFX remain click-through even where visibly painted.
      return lastMask;
    },
  };
}
