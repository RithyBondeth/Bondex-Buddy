import type { PetKind, PetMood, PetPose } from './pet-animation';
import { drawHero, type HeroPose } from '../../shared/hero-motion';

export const PET_RESOLUTION = 128;

type Eye = {
  x: number;
  y: number;
  width: number;
  height: number;
  center: number;
};

export interface SpiritRenderExtras {
  elapsed?: number;
  squish?: number;
  lookY?: number;
  earTwitch?: number;
  tailWave?: number;
  blush?: number;
  glow?: number;
  reduced?: boolean;
}

// Coordinates are on the 128 × 128 preview grid, not the source image resolution.
const faces: Partial<Record<PetKind, { eyes: Eye[]; ink: string }>> = {
  ember: {
    ink: '#4e2f24',
    eyes: [
      { x: 45, y: 51, width: 11, height: 6, center: 50 },
      { x: 71, y: 51, width: 12, height: 6, center: 77 },
    ],
  },
  moon: {
    ink: '#55382a',
    eyes: [
      { x: 34, y: 51, width: 14, height: 7, center: 41 },
      { x: 63, y: 51, width: 15, height: 7, center: 70 },
    ],
  },
  moss: {
    ink: '#615034',
    eyes: [
      { x: 46, y: 65, width: 7, height: 7, center: 50 },
      { x: 73, y: 65, width: 7, height: 7, center: 76 },
    ],
  },
  'blue-jelly': {
    ink: '#153e68',
    eyes: [
      { x: 40, y: 56, width: 8, height: 8, center: 44 },
      { x: 80, y: 56, width: 8, height: 8, center: 84 },
    ],
  },
};

type PreparedPetBase = {
  base: HTMLCanvasElement;
  alphaMask: Uint8Array;
};

const preparedBaseCache = new WeakMap<
  HTMLImageElement,
  Map<string, PreparedPetBase>
>();
const heroMaskCache = new WeakMap<HTMLImageElement, Uint8Array>();

function buildAlphaMask(data: Uint8ClampedArray): Uint8Array {
  const count = PET_RESOLUTION * PET_RESOLUTION;
  const mask = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    mask[i] = data[i * 4 + 3];
  }
  return mask;
}

function getPreparedBase(
  image: HTMLImageElement,
  kind: PetKind,
  mood: PetMood,
): PreparedPetBase | null {
  let byVariant = preparedBaseCache.get(image);
  const key = `${kind}:${mood}`;
  const cached = byVariant?.get(key);
  if (cached) return cached;

  const base = document.createElement('canvas');
  base.width = base.height = PET_RESOLUTION;
  const context = base.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, PET_RESOLUTION, PET_RESOLUTION);

  const frame = context.getImageData(0, 0, PET_RESOLUTION, PET_RESOLUTION);
  const face = faces[kind];
  if (mood === 'idle' && face) {
    const { data } = frame;
    for (const eye of face.eyes) {
      for (let y = eye.y; y < eye.y + eye.height; y++) {
        for (let x = eye.x; x < eye.x + eye.width; x++) {
          const offset = (y * PET_RESOLUTION + x) * 4;
          // Only replace the dark eye pixels, sampling the fur directly above.
          if (
            data[offset + 3] < 128 ||
            data[offset] + data[offset + 1] + data[offset + 2] >= 300
          )
            continue;
          const fur = ((eye.y - 2) * PET_RESOLUTION + x) * 4;
          data[offset] = data[fur];
          data[offset + 1] = data[fur + 1];
          data[offset + 2] = data[fur + 2];
          data[offset + 3] = data[fur + 3];
        }
      }
    }
    context.putImageData(frame, 0, 0);
  }

  const entry: PreparedPetBase = {
    base,
    alphaMask: buildAlphaMask(frame.data),
  };
  if (!byVariant) {
    byVariant = new Map();
    preparedBaseCache.set(image, byVariant);
  }
  byVariant.set(key, entry);
  return entry;
}

/** Lightweight cached hit-tester for articulated heroes that render directly via HeroRig. */
export function createHeroHitTest(
  image: HTMLImageElement,
): ((x: number, y: number) => boolean) | null {
  let mask = heroMaskCache.get(image);
  if (!mask) {
    const probe = document.createElement('canvas');
    probe.width = probe.height = PET_RESOLUTION;
    const context = probe.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0, PET_RESOLUTION, PET_RESOLUTION);
    mask = buildAlphaMask(
      context.getImageData(0, 0, PET_RESOLUTION, PET_RESOLUTION).data,
    );
    heroMaskCache.set(image, mask);
  }
  const alphaMask = mask;
  return (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < 1 &&
    y < 1 &&
    alphaMask[
      Math.floor(y * PET_RESOLUTION) * PET_RESOLUTION +
        Math.floor(x * PET_RESOLUTION)
    ] >= 128;
}

/** Render-time eye & secondary-motion layers leave the preserved PNG artwork untouched. */
export function createPetRenderer(
  image: HTMLImageElement,
  kind: PetKind,
  mood: PetMood,
) {
  const prepared = getPreparedBase(image, kind, mood);
  if (!prepared) return null;
  const { base, alphaMask } = prepared;
  const face = faces[kind];
  const layer = document.createElement('canvas');
  layer.width = layer.height = PET_RESOLUTION;
  const pen = layer.getContext('2d');
  if (!pen) return null;
  pen.imageSmoothingEnabled = false;

  const draw = (
    output: CanvasRenderingContext2D,
    pose: PetPose,
    hero?: HeroPose,
    extras?: SpiritRenderExtras,
  ) => {
    output.clearRect(0, 0, PET_RESOLUTION, PET_RESOLUTION);
    if (hero) {
      drawHero(output, image, hero, 0, 0, PET_RESOLUTION);
      return;
    }
    const reduced = Boolean(extras?.reduced);
    const elapsed = Number.isFinite(extras?.elapsed)
      ? Math.max(0, extras!.elapsed!)
      : 0;
    const lookY = reduced
      ? 0
      : Math.round(Math.max(-1, Math.min(1, extras?.lookY ?? 0)));
    const squish = reduced ? 1 : (extras?.squish ?? 1);
    const earTwitch = reduced ? 0 : Math.round(extras?.earTwitch ?? 0);
    const tailWave = reduced ? 0 : Math.round(extras?.tailWave ?? 0);
    const blush = reduced ? 0 : Math.max(0, Math.min(1, extras?.blush ?? 0));

    pen.clearRect(0, 0, PET_RESOLUTION, PET_RESOLUTION);

    // Subtle species-specific secondary articulation before face compositing.
    if (!reduced && kind === 'moon') {
      // Animate Moon's ears (top band) and curling right tail cleanly on pixel rows.
      const earSplit = 42;
      const tailX = 88;
      // Left ear & crown stay steady; right ear twitches gently.
      pen.drawImage(base, 0, 0, 62, earSplit, 0, 0, 62, earSplit);
      pen.drawImage(
        base,
        62,
        0,
        PET_RESOLUTION - 62,
        earSplit,
        62,
        earTwitch,
        PET_RESOLUTION - 62,
        earSplit,
      );
      // Main body without tail.
      pen.drawImage(
        base,
        0,
        earSplit,
        tailX,
        PET_RESOLUTION - earSplit,
        0,
        earSplit,
        tailX,
        PET_RESOLUTION - earSplit,
      );
      // Curling tail waves horizontally in progressive row slices.
      for (let y = earSplit; y < PET_RESOLUTION; y += 4) {
        const weight = Math.max(0, 1 - (y - 54) / 64);
        const dx = Math.round(tailWave * weight);
        pen.drawImage(
          base,
          tailX,
          y,
          PET_RESOLUTION - tailX,
          4,
          tailX + dx,
          y,
          PET_RESOLUTION - tailX,
          4,
        );
      }
      // Subtle forehead crescent glow during active magic or affection.
      if ((extras?.glow ?? 0) > 0.08) {
        pen.save();
        pen.globalAlpha = Math.min(0.65, extras!.glow! * 0.65);
        pen.fillStyle = '#fff0b3';
        pen.fillRect(52, 30, 8, 12);
        pen.restore();
      }
    } else if (!reduced && kind === 'moss') {
      // Animate Moss's tall left ear, sprout, and floppy right ear independently!
      const earLine = 52;
      const sproutBounce = Math.round(Math.sin(elapsed / 520) * 1.4);
      // Upright left ear
      pen.drawImage(base, 0, 0, 52, earLine, 0, earTwitch, 52, earLine);
      // Center leaf sprout
      pen.drawImage(base, 52, 0, 24, earLine, 52, sproutBounce, 24, earLine);
      // Floppy right ear
      pen.drawImage(
        base,
        76,
        0,
        PET_RESOLUTION - 76,
        earLine,
        76,
        -earTwitch + Math.round(Math.sin(elapsed / 780) * 1.2),
        PET_RESOLUTION - 76,
        earLine,
      );
      // Round mossy body
      pen.drawImage(
        base,
        0,
        earLine,
        PET_RESOLUTION,
        PET_RESOLUTION - earLine,
        0,
        earLine,
        PET_RESOLUTION,
        PET_RESOLUTION - earLine,
      );
    } else if (!reduced && kind === 'blue-jelly') {
      // Bell upper body stays crisp; lower tentacles undulate in a fluid aquatic wave!
      const tentacleStart = 80;
      pen.drawImage(
        base,
        0,
        0,
        PET_RESOLUTION,
        tentacleStart,
        0,
        0,
        PET_RESOLUTION,
        tentacleStart,
      );
      const speed = elapsed / 260;
      for (let y = tentacleStart; y < PET_RESOLUTION; y += 4) {
        const depth = (y - tentacleStart) / (PET_RESOLUTION - tentacleStart);
        const waveDx = Math.round(
          Math.sin(speed - depth * 2.6) * (2.6 * depth + 0.6),
        );
        pen.drawImage(
          base,
          0,
          y,
          PET_RESOLUTION,
          4,
          waveDx,
          y,
          PET_RESOLUTION,
          4,
        );
      }
      // Gentle bioluminescent shimmer inside the jelly dome.
      if ((extras?.glow ?? 0) > 0.05) {
        pen.save();
        pen.globalAlpha = Math.min(0.4, extras!.glow! * 0.35);
        pen.fillStyle = '#d4fbff';
        pen.fillRect(42, 32, 24, 8);
        pen.restore();
      }
    } else {
      pen.drawImage(base, 0, 0);
    }

    if (mood === 'idle' && face) {
      for (const eye of face.eyes) {
        const x = eye.center + pose.look;
        const y = eye.y + 1 + lookY;
        pen.fillStyle = face.ink;
        if (kind === 'blue-jelly') {
          if (pose.happy) {
            // Cute curved happy jelly eyes (^ ^)
            pen.fillRect(x - 4, eye.y + 4, 2, 2);
            pen.fillRect(x - 2, eye.y + 2, 4, 2);
            pen.fillRect(x + 2, eye.y + 4, 2, 2);
          } else {
            const height = Math.max(2, Math.round(eye.height * pose.eyes));
            pen.fillRect(
              x - eye.width / 2,
              eye.y + eye.height - height + lookY,
              eye.width,
              height,
            );
            if (height >= 6) {
              pen.fillStyle = '#e5fbff';
              pen.fillRect(
                x - eye.width / 2 + 1,
                eye.y + eye.height - height + 1 + lookY,
                2,
                2,
              );
            }
          }
        } else if (pose.happy) {
          pen.fillRect(x - 3, y + 3, 2, 2);
          pen.fillRect(x - 1, y + 1, 3, 2);
          pen.fillRect(x + 2, y + 3, 2, 2);
        } else if (pose.eyes < 0.25) {
          pen.fillRect(x - 3, y + 3, 6, 1);
          pen.fillRect(x - 2, y + 4, 4, 1);
        } else {
          const height = Math.max(2, Math.round(5 * pose.eyes));
          pen.fillRect(x - 2, y + 5 - height, 4, height);
          if (height >= 4) {
            pen.fillStyle = '#fff2d8';
            pen.fillRect(x - 1, y + 6 - height, 1, 1);
          }
        }
      }
      // Rosy warm blush when being petted or thrilled!
      if (blush > 0.15) {
        pen.save();
        pen.globalAlpha = blush * 0.45;
        pen.fillStyle = kind === 'blue-jelly' ? '#f4a8e4' : '#ff9c8a';
        const leftEye = face.eyes[0]!;
        const rightEye = face.eyes[1]!;
        pen.fillRect(leftEye.center - 9, leftEye.y + leftEye.height + 2, 7, 4);
        pen.fillRect(
          rightEye.center + 3,
          rightEye.y + rightEye.height + 2,
          7,
          4,
        );
        pen.restore();
      }
    }

    output.save();
    output.imageSmoothingEnabled = false;
    if (Math.abs(squish - 1) > 0.002) {
      const anchorY = kind === 'blue-jelly' ? 96 : 118;
      output.translate(PET_RESOLUTION / 2, anchorY);
      output.scale(1 / Math.sqrt(squish), squish);
      output.translate(-PET_RESOLUTION / 2, -anchorY);
    }
    const split = kind === 'moss' ? 85 : 72;
    // Move the head/shoulders up a pixel; stretch the chest back to the feet.
    output.drawImage(
      layer,
      0,
      0,
      PET_RESOLUTION,
      split,
      pose.lean,
      -pose.lift - pose.inhale,
      PET_RESOLUTION,
      split,
    );
    output.drawImage(
      layer,
      0,
      split,
      PET_RESOLUTION,
      PET_RESOLUTION - split,
      pose.lean,
      split - pose.lift - pose.inhale,
      PET_RESOLUTION,
      PET_RESOLUTION - split + pose.inhale,
    );
    output.restore();
  };
  return Object.assign(draw, {
    contains: (x: number, y: number) =>
      x >= 0 &&
      y >= 0 &&
      x < 1 &&
      y < 1 &&
      alphaMask[
        Math.floor(y * PET_RESOLUTION) * PET_RESOLUTION +
          Math.floor(x * PET_RESOLUTION)
      ] >= 128,
  });
}
