import { phase, type AbilityPose } from './abilities';
import type { HeroId } from './hero-motion';

type Side = 'left' | 'right';
type Rect = [number, number, number, number];
const joints = { left: [11, 21], right: [25, 21] } as const;
// Arm travel and vertical weight transfer per planted step.
const strides: Record<HeroId, readonly [number, number]> = {
  'spider-man': [1.22, 0.72],
  'iron-man': [0.76, 0.68],
  thor: [1.12, 1.0],
  hulk: [1.32, 1.24],
  'captain-america': [1.05, 0.92],
  'black-widow': [0.92, 0.72],
  hawkeye: [0.96, 0.88],
};

// Expressive face/emblem coordinates on the 36 × 36 hero pixel grid.
const faceZones: Record<
  HeroId,
  {
    skin: string;
    eyes: readonly [number, number, number, number][];
    blinkPeriod: number;
    glow?: string;
  }
> = {
  'spider-man': {
    skin: '#c43137',
    eyes: [
      [11, 11, 4, 4],
      [21, 11, 4, 4],
    ],
    blinkPeriod: 4300,
  },
  'iron-man': {
    skin: '#d99b43',
    eyes: [
      [12, 11, 4, 2],
      [20, 11, 4, 2],
    ],
    blinkPeriod: 5600,
    glow: '#9cf6ff',
  },
  thor: {
    skin: '#e0a978',
    eyes: [
      [13, 12, 2, 2],
      [21, 12, 2, 2],
    ],
    blinkPeriod: 4900,
    glow: '#9fd2ff',
  },
  hulk: {
    skin: '#7db167',
    eyes: [
      [13, 12, 2, 2],
      [21, 12, 2, 2],
    ],
    blinkPeriod: 5400,
    glow: '#b9ff92',
  },
  'captain-america': {
    skin: '#e7ab7f',
    eyes: [
      [15, 13, 1, 1],
      [20, 13, 1, 1],
    ],
    blinkPeriod: 4700,
  },
  'black-widow': {
    skin: '#e3a581',
    eyes: [
      [14, 12, 1, 2],
      [21, 12, 1, 2],
    ],
    blinkPeriod: 4500,
    glow: '#88d6ff',
  },
  hawkeye: {
    skin: '#dfa47a',
    eyes: [
      [13, 13, 2, 2],
      [21, 13, 2, 2],
    ],
    blinkPeriod: 5100,
    glow: '#ddb7ff',
  },
};

const rad = Math.PI / 180;
const sweep = (t: number, start: number, peak: number, release: number) =>
  Math.sin((phase(t, start, peak) * Math.PI) / 2) *
  Math.cos((phase(t, peak, release) * Math.PI) / 2);

export function armAngles(id: HeroId, t: number): Record<Side, number> {
  switch (id) {
    case 'spider-man':
      return {
        left: 52 * sweep(t, 0.18, 0.48, 0.86),
        right: -157 * sweep(t, 0.02, 0.23, 0.76),
      };
    case 'iron-man':
      return {
        left: 28 * sweep(t, 0.07, 0.32, 0.88),
        right: -105 * sweep(t, 0.17, 0.38, 0.84),
      };
    case 'thor':
      return {
        left: 148 * sweep(t, 0.02, 0.4, 0.58) - 34 * sweep(t, 0.51, 0.6, 0.87),
        right: -30 * sweep(t, 0.16, 0.4, 0.66),
      };
    case 'hulk':
      return {
        left: 142 * sweep(t, 0.17, 0.43, 0.57),
        right: -137 * sweep(t, 0.16, 0.43, 0.56),
      };
    case 'captain-america':
      return {
        left: 96 * sweep(t, 0.03, 0.33, 0.63) + 34 * sweep(t, 0.68, 0.83, 1),
        right: -47 * sweep(t, 0.12, 0.32, 0.73),
      };
    case 'black-widow':
      return {
        left: 108 * sweep(t, 0.39, 0.62, 0.88),
        right: -106 * sweep(t, 0.09, 0.32, 0.56),
      };
    case 'hawkeye':
      return {
        left: -53 * sweep(t, 0.02, 0.4, 0.71),
        right: -16 * sweep(t, 0.06, 0.42, 0.76),
      };
  }
}

export function trickArmAngles(id: HeroId, t: number): Record<Side, number> {
  switch (id) {
    case 'spider-man':
      return {
        left: 26 * sweep(t, 0.15, 0.48, 0.85),
        right: -128 * sweep(t, 0.08, 0.38, 0.78),
      };
    case 'iron-man':
      return {
        left: 26 * sweep(t, 0.12, 0.45, 0.9),
        right: -26 * sweep(t, 0.12, 0.45, 0.9),
      };
    case 'thor': {
      const spin = sweep(t, 0.15, 0.5, 0.88);
      return {
        left: 65 * spin + Math.sin(t * Math.PI * 6) * 28 * spin,
        right: -18 * spin,
      };
    }
    case 'hulk': {
      const thump = sweep(t, 0.12, 0.38, 0.62) + sweep(t, 0.48, 0.68, 0.9);
      return { left: -34 * thump, right: 34 * thump };
    }
    case 'captain-america':
      return {
        left: 44 * sweep(t, 0.12, 0.48, 0.88),
        right: -18 * sweep(t, 0.2, 0.52, 0.86),
      };
    case 'black-widow':
      return {
        left: 52 * sweep(t, 0.1, 0.42, 0.82),
        right: -52 * sweep(t, 0.18, 0.5, 0.9),
      };
    case 'hawkeye':
      return {
        left: -42 * sweep(t, 0.1, 0.48, 0.82),
        right: -12 * sweep(t, 0.14, 0.5, 0.84),
      };
  }
}

// Both the sprite and the particle emitter rotate around the same shoulder.
export function handPosition(
  id: HeroId,
  t: number,
  body: AbilityPose,
  side: Side,
  localX: number,
  localY: number,
  customAngles?: Record<Side, number>,
): [number, number] {
  const a = (customAngles ?? armAngles(id, t))[side] * rad,
    [px, py] = joints[side];
  const dx = localX - px,
    dy = localY - py;
  const x =
    (px + dx * Math.cos(a) - dy * Math.sin(a) - 18) / Math.sqrt(body.stretch);
  const y = (py + dx * Math.sin(a) + dy * Math.cos(a) - 32) * body.stretch;
  const b = body.tilt * rad;
  return [
    body.x + x * Math.cos(b) - y * Math.sin(b),
    -body.lift + x * Math.sin(b) + y * Math.cos(b),
  ];
}

export interface HeroRigOptions {
  stride: number;
  wall: number;
  running: boolean;
  /** Optional continuous elapsed time (ms) for subtle blinking, breathing, and glow pulses. */
  elapsed?: number;
  /** Horizontal cursor gaze in [-1, 1]. */
  lookX?: number;
  /** Vertical cursor gaze in [-1, 1]. */
  lookY?: number;
  /** Happy / petting expression intensity in [0, 1]. */
  happy?: number;
  /** Calm resting / sleeping flag. */
  sleeping?: boolean;
  /** Focus / working flag. */
  working?: boolean;
  /** Carried / dragged flag. */
  dragging?: boolean;
  /** Active trick progress in [0, 1] when playing a stationary trick. */
  trickT?: number;
  /** Subtle squash/stretch multiplier around feet. */
  squish?: number;
  /** Reduced motion flag: disables secondary eye/arm animations. */
  reduced?: boolean;
}

function isBlinking(elapsed: number, period: number): boolean {
  const cycle = Math.floor(elapsed / period);
  const phaseMs = elapsed % period;
  const start = period - 420;
  if (phaseMs >= start && phaseMs < start + 140) return true;
  // Occasional lively double-blink.
  return cycle % 3 === 1 && phaseMs >= start + 230 && phaseMs < start + 340;
}

type HeroParts = {
  core: HTMLCanvasElement;
  arms: { left: HTMLCanvasElement; right: HTMLCanvasElement };
};

const heroPartsCache = new WeakMap<HTMLImageElement, Map<HeroId, HeroParts>>();

function getHeroParts(id: HeroId, image: HTMLImageElement): HeroParts {
  let byHero = heroPartsCache.get(image);
  const cached = byHero?.get(id);
  if (cached) return cached;

  function sheet() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 36;
    const pen = canvas.getContext('2d')!;
    pen.imageSmoothingEnabled = false;
    return { canvas, pen };
  }
  const core = sheet();
  core.pen.drawImage(image, 0, 0, 36, 36);
  let left: Rect[] = [[8, 20, 4, 8]],
    right: Rect[] = [[24, 20, 4, 8]];
  if (id === 'thor') left = [[2, 17, 10, 13]];
  if (id === 'hulk') {
    left = [
      [6, 19, 7, 7],
      [6, 26, 4, 3],
    ];
    right = [
      [23, 19, 7, 7],
      [26, 26, 4, 3],
    ];
  }
  if (id === 'hawkeye')
    right = [
      [24, 20, 3, 8],
      [27, 14, 5, 15],
    ];
  if (id === 'captain-america') left = [[5, 20, 10, 12]];
  const cut = (rects: Rect[]) => {
    const part = sheet();
    for (const rect of rects) {
      part.pen.drawImage(core.canvas, ...rect, ...rect);
      core.pen.clearRect(...rect);
    }
    return part.canvas;
  };
  const arms = { left: cut(left), right: cut(right) };
  if (id === 'captain-america') {
    // The original shield overlaps the left boot. Mirror the exposed right boot underneath it.
    core.pen.save();
    core.pen.translate(36, 0);
    core.pen.scale(-1, 1);
    core.pen.drawImage(core.canvas, 21, 20, 3, 12, 21, 20, 3, 12);
    core.pen.restore();
  }

  const parts: HeroParts = { core: core.canvas, arms };
  if (!byHero) {
    byHero = new Map();
    heroPartsCache.set(image, byHero);
  }
  byHero.set(id, parts);
  return parts;
}

/** Cut the original pixels once. A held prop travels with the hand that owns it. */
export function createHeroRig(id: HeroId, image: HTMLImageElement) {
  const { core, arms } = getHeroParts(id, image);
  const face = faceZones[id];

  return (
    c: CanvasRenderingContext2D,
    t: number,
    x: number,
    y: number,
    size: number,
    facing = 1,
    gait?: Partial<HeroRigOptions>,
  ) => {
    const elapsed = Number.isFinite(gait?.elapsed)
      ? Math.max(0, gait!.elapsed!)
      : 0;
    const reduced = Boolean(gait?.reduced);
    const happy = reduced ? 0 : Math.max(0, Math.min(1, gait?.happy ?? 0));
    const lookX = reduced
      ? 0
      : Math.max(-1, Math.min(1, gait?.lookX ?? 0)) * facing;
    const lookY = reduced ? 0 : Math.max(-1, Math.min(1, gait?.lookY ?? 0));
    const squish = reduced ? 1 : (gait?.squish ?? 1);
    const sleeping = Boolean(gait?.sleeping);
    const working = Boolean(gait?.working);
    const dragging = Boolean(gait?.dragging) && !reduced;
    const trickT = gait?.trickT;
    const hasGait =
      gait !== undefined &&
      gait.stride !== undefined &&
      (gait.stride !== 0 || (gait.wall ?? 0) > 0 || Boolean(gait.running));
    const isAbility = !hasGait && trickT === undefined && t > 0 && t < 1;

    c.save();
    c.translate(x + (facing < 0 ? size : 0), y);
    c.scale((size / 36) * facing, size / 36);
    if (Math.abs(squish - 1) > 0.002) {
      c.translate(18, 32);
      c.scale(1 / Math.sqrt(squish), squish);
      c.translate(-18, -32);
    }
    c.imageSmoothingEnabled = false;

    let angles: Record<Side, number>;
    let headOffsetX = Math.round(lookX);
    let headOffsetY = sleeping ? 2 : working ? 1 : 0;
    let bodyBob = 0;
    let legSwing = 0;

    if (dragging) {
      const kick = Math.sin(elapsed / 95);
      angles = { left: -125 + kick * 18, right: 125 - kick * 18 };
      legSwing = kick * 2.2;
      bodyBob = Math.sin(elapsed / 140) * 0.8;
    } else if (hasGait) {
      const stride = gait.stride ?? 0;
      const wall = gait.wall ?? 0;
      const running = Boolean(gait.running);
      const [weight, bob] = strides[id];
      const swing = stride * weight;
      if (id === 'iron-man' && (running || wall > 0.1)) {
        // Iron Man glides on boot repulsors with swept-back stabilizers.
        const hoverWave = Math.sin(elapsed / 160);
        angles = {
          left: 22 + hoverWave * 5,
          right: -22 - hoverWave * 5,
        };
        bodyBob = 2.4 + hoverWave * 0.8;
        legSwing = hoverWave * 0.5;
      } else if (id === 'spider-man' && wall > 0.1) {
        // Nimble spider-crawl with wide alternating reach.
        const raised = -112 * wall;
        angles = { left: raised + swing * 15, right: raised - swing * 15 };
        bodyBob = Math.abs(swing) * 0.45;
        legSwing = swing * 1.1;
      } else if (id === 'captain-america' && running) {
        // Shield braced forward while right arm pumps.
        angles = {
          left: 24 + swing * 4,
          right: -swing * 11,
        };
        bodyBob = Math.abs(swing) * bob * 0.5;
        legSwing = swing;
      } else {
        const raised = -105 * wall;
        const arc = wall ? 11 : running ? 10 : 5.5;
        angles = { left: raised + swing * arc, right: raised - swing * arc };
        bodyBob = Math.abs(swing) * bob * (running ? 0.52 : 0.25);
        legSwing = swing;
      }
      headOffsetX = 0;
      headOffsetY = Math.abs(legSwing) > 1.5 ? -1 : 0;
    } else if (trickT !== undefined) {
      angles = trickArmAngles(id, trickT);
      headOffsetX = 0;
    } else if (isAbility) {
      angles = armAngles(id, t);
      headOffsetX = 0;
    } else {
      // Alive stationary idle / working / sleeping / petting arm sway!
      const breathWave = reduced ? 0 : Math.sin(elapsed / 680);
      const happyBounce =
        happy > 0.1 ? Math.sin(elapsed / 110) * 18 * happy : 0;
      const idleSwing = sleeping
        ? 0
        : working
          ? Math.sin(elapsed / 420) * 4
          : breathWave * 4.5;
      angles = {
        left: idleSwing - happyBounce,
        right: -idleSwing + happyBounce,
      };
      if (!reduced && !sleeping) {
        const breathPeriod = id === 'hulk' ? 4700 : 3800;
        const breath =
          (1 -
            Math.cos(((elapsed % breathPeriod) / breathPeriod) * Math.PI * 2)) /
          2;
        headOffsetY +=
          (working ? 0.5 : -0.6) * breath +
          (happy > 0.2 ? -Math.abs(Math.sin(elapsed / 130)) * 1.2 * happy : 0);
      }
    }

    const headY = Math.round(headOffsetY);
    const bobPx = Math.round(bodyBob);
    c.translate(0, -bobPx);

    // Draw articulated head (rows 0..17), torso (17..29), and legs (29..36).
    if (isAbility) {
      c.drawImage(core, 0, 0);
    } else {
      // Head with smooth horizontal gaze & vertical bob.
      c.drawImage(core, 0, 0, 36, 17, headOffsetX, headY, 36, 17);
      // Torso connecting head cleanly to waist.
      c.drawImage(core, 0, 17, 36, 12, 0, 17 + headY, 36, 12 - headY);
      // Left and right legs with smooth stride / dangle kick.
      for (const side of [-1, 1]) {
        const start = side < 0 ? 0 : 18;
        const step = legSwing * side;
        c.drawImage(
          core,
          start,
          29,
          18,
          7,
          start + Math.round(step * 0.48),
          29 - Math.round(Math.max(0, step) * 0.55),
          18,
          7,
        );
      }
    }

    // Expressive face/emblem pixel overlays (blinks, happy squint, glowing visor/arc reactor).
    if (!reduced) {
      const blink =
        !isAbility &&
        !sleeping &&
        happy < 0.25 &&
        isBlinking(elapsed, face.blinkPeriod);
      const eyeDx = isAbility ? 0 : headOffsetX;
      const eyeDy = isAbility ? 0 : headY;

      if (id === 'iron-man') {
        // Subtle pulsing cyan glow on the Arc Reactor and visor eyes.
        const pulse = sleeping
          ? 0.25
          : 0.55 +
            0.35 * Math.sin(elapsed / 420) +
            happy * 0.3 +
            (working ? 0.15 : 0);
        c.save();
        c.globalAlpha = Math.min(0.95, pulse);
        c.fillStyle = '#bffbff';
        c.fillRect(16, 21 + Math.round(eyeDy * 0.5), 4, 3);
        if (sleeping) {
          c.globalAlpha = 0.75;
          c.fillStyle = '#6c4928';
          for (const [ex, ey, ew, eh] of face.eyes)
            c.fillRect(ex + eyeDx, ey + eyeDy, ew, eh);
        } else if (happy > 0.25) {
          c.globalAlpha = 0.9;
          c.fillStyle = '#e5ffff';
          for (const [ex, ey, ew] of face.eyes)
            c.fillRect(ex + eyeDx, ey + eyeDy, ew, 1);
        } else if (Math.abs(lookY) > 0.35 && !isAbility) {
          c.globalAlpha = 0.7;
          c.fillStyle = '#e9ffff';
          for (const [ex, ey, ew] of face.eyes)
            c.fillRect(ex + eyeDx, ey + eyeDy + (lookY < 0 ? 0 : 1), ew, 1);
        }
        c.restore();
      } else if (sleeping || blink) {
        c.fillStyle = face.skin;
        for (const [ex, ey, ew, eh] of face.eyes) {
          c.fillRect(ex + eyeDx, ey + eyeDy, ew, eh);
        }
        c.fillStyle = '#2c1f24';
        for (const [ex, ey, ew, eh] of face.eyes) {
          c.fillRect(ex + eyeDx, ey + eyeDy + Math.max(0, eh - 1), ew, 1);
        }
      } else if (happy > 0.25) {
        // Warm happy-squint eyes (^ ^) during petting & celebrations!
        c.fillStyle = face.skin;
        for (const [ex, ey, ew, eh] of face.eyes) {
          c.fillRect(ex + eyeDx, ey + eyeDy, ew, eh);
        }
        c.fillStyle = id === 'spider-man' ? '#fff7e0' : '#2c1f24';
        for (const [ex, ey, ew, eh] of face.eyes) {
          const midY = ey + eyeDy + Math.floor(eh / 2);
          c.fillRect(ex + eyeDx, midY, ew, 1);
          if (ew >= 3) {
            c.fillRect(ex + eyeDx + 1, midY - 1, ew - 2, 1);
          }
        }
      } else if (
        id === 'spider-man' &&
        (trickT !== undefined || isAbility || working)
      ) {
        // Narrow Spider-Man's expressive mask lenses while focused or acting.
        c.fillStyle = '#221720';
        c.fillRect(11 + eyeDx, 11 + eyeDy, 4, 1);
        c.fillRect(21 + eyeDx, 11 + eyeDy, 4, 1);
      } else if (
        id === 'thor' &&
        ((isAbility && t > 0.18 && t < 0.68) ||
          (trickT !== undefined && trickT > 0.2 && trickT < 0.78))
      ) {
        // Storm-charged eyes for Thor during Thunder Call & Mjolnir spin.
        c.fillStyle = '#d4f3ff';
        for (const [ex, ey, ew, eh] of face.eyes) {
          c.fillRect(ex + eyeDx, ey + eyeDy, ew, eh);
        }
      }
    }

    // Draw left & right articulated arms and props.
    for (const side of ['left', 'right'] as const) {
      const [px, py] = joints[side];
      c.save();
      c.translate(px, py + Math.round(headY * 0.4));
      c.rotate(angles[side] * rad);
      c.translate(-px, -py);
      if (
        !hasGait &&
        trickT === undefined &&
        id === 'captain-america' &&
        side === 'left' &&
        t > 0.22 &&
        t < 0.83
      ) {
        c.translate(36, 0);
        c.scale(-1, 1);
        c.drawImage(arms.right, 0, 0);
      } else c.drawImage(arms[side], 0, 0);
      c.restore();
    }
    c.restore();
  };
}
