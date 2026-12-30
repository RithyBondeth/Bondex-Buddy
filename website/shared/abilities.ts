import {
  REACTION_MS as ABILITY_MS,
  type DeskSpiritId,
} from '../src/lib/pet-animation';
import type { HeroId } from './hero-motion';

export type CompanionId = HeroId | DeskSpiritId;

export const abilityNames = {
  ember: 'Foxfire spiral',
  moon: 'Constellation dance',
  moss: 'Wildflower bloom',
  'blue-jelly': 'Bubble bloom',
  'spider-man': 'Web swing',
  'iron-man': 'Repulsor flight',
  thor: 'Thunder call',
  hulk: 'Gamma stomp',
  'captain-america': 'Shield ricochet',
  'black-widow': 'Widow’s bite',
  hawkeye: 'Trick shot',
} satisfies Record<CompanionId, string>;

export const trickNames = {
  ember: 'Tail flicker',
  moon: 'Crescent drift',
  moss: 'Sprout bounce',
  'blue-jelly': 'Tide twirl',
  'spider-man': 'Web check',
  'iron-man': 'Hover scan',
  thor: 'Mjolnir spin',
  hulk: 'Chest thump',
  'captain-america': 'Shield polish',
  'black-widow': 'Stinger charge',
  hawkeye: 'String check',
} satisfies Record<CompanionId, string>;

export { ABILITY_MS };
export const TRICK_MS = 1350;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
export const phase = (t: number, from: number, to: number) =>
  clamp((t - from) / (to - from));

/** Zero-jerk quintic smootherstep for buttery transitions between keyframes. */
export const smootherstep = (value: number) => {
  const u = clamp(value);
  return u * u * u * (u * (6 * u - 15) + 10);
};

/** A manual replay takes priority, including during focus. Automatic performances are idle-only. */
export function abilityTime(
  elapsed: number,
  replayAge: number,
  idle: boolean,
  calm: boolean,
) {
  if (calm) return null;
  if (replayAge >= 0 && replayAge < ABILITY_MS) return replayAge / ABILITY_MS;
  if (!idle || !Number.isFinite(elapsed)) return null;
  const age = (Math.max(0, elapsed) % 14500) - 1700;
  if (age < 0 || age >= ABILITY_MS || replayAge - age < ABILITY_MS + 1800)
    return null;
  return age / ABILITY_MS;
}

// Normalized time, horizontal travel, height above the ground, tilt in degrees, vertical stretch.
type Key = readonly [number, number, number, number, number];
const still: Key = [0, 0, 0, 0, 1];
const home: Key = [1, 0, 0, 0, 1];

const motion: Record<CompanionId, readonly Key[]> = {
  ember: [
    still,
    [0.14, -2.5, 0, -9, 0.87],
    [0.28, 1.5, 5.5, 5, 1.09],
    [0.45, 3.5, 8, 10, 1.04],
    [0.64, -1, 3.5, -5, 1.02],
    [0.78, 0, 0, 2, 0.88],
    [0.89, 0, 0.8, -1, 1.03],
    home,
  ],
  moon: [
    still,
    [0.18, 0, 0.5, -5, 0.94],
    [0.44, -2.5, 9.5, -10, 1.06],
    [0.66, 2.5, 10.5, 8, 1.03],
    [0.84, 0.5, 3, -2, 0.97],
    [0.92, 0, 0, 0, 0.95],
    home,
  ],
  moss: [
    still,
    [0.12, 0, 0, -2, 0.82],
    [0.3, -3.5, 9.5, -11, 1.11],
    [0.46, -3, 0, -3, 0.84],
    [0.65, 3.5, 7, 10, 1.08],
    [0.8, 1, 0, 3, 0.88],
    [0.9, 0, 1.2, -1, 1.03],
    home,
  ],
  'blue-jelly': [
    still,
    [0.16, -2, 1.5, -8, 0.85],
    [0.42, 1.5, 11.5, 7, 1.13],
    [0.65, 3.5, 14, 10, 1.04],
    [0.83, -1, 6, -5, 0.94],
    [0.92, 0, 1, 1, 0.98],
    home,
  ],
  'spider-man': [
    still,
    [0.13, -4.5, 0, -14, 0.76],
    [0.31, -8, 7.5, -24, 1.07],
    [0.53, 3.5, 17.5, 25, 0.96],
    [0.69, 9.5, 9.5, 17, 1.08],
    [0.82, 4.5, 0, -11, 0.76],
    [0.91, 1.5, 0.5, -3, 1.03],
    home,
  ],
  'iron-man': [
    still,
    [0.16, 0, 0, -2, 0.89],
    [0.36, -2, 9.5, -6, 1.05],
    [0.56, -4.5, 13, -11, 1.02],
    [0.72, -3.5, 11.5, -7, 1],
    [0.86, -1, 4.5, 2, 0.97],
    [0.94, 0, 0, 0, 0.93],
    home,
  ],
  thor: [
    still,
    [0.18, -2, 0, -10, 0.9],
    [0.42, -0.5, 9, -15, 1.09],
    [0.54, 3.5, 0, 14, 0.81],
    [0.68, 2.5, 0.5, 7, 0.98],
    [0.84, 1, 0, 2, 0.96],
    home,
  ],
  hulk: [
    still,
    [0.21, -1.5, 0, -7, 0.72],
    [0.41, 1, 15.5, 9, 1.12],
    [0.53, 3.5, 0, 4, 0.66],
    [0.66, 2.5, 1, -6, 0.94],
    [0.82, 1, 0, -2, 0.92],
    home,
  ],
  'captain-america': [
    still,
    [0.19, -3.5, 0, -17, 0.89],
    [0.36, 3.5, 3, 16, 1.07],
    [0.58, 1.5, 1, 5, 0.98],
    [0.8, -2.5, 1.5, -12, 0.9],
    [0.91, -0.5, 0, -2, 1.02],
    home,
  ],
  'black-widow': [
    still,
    [0.17, -4.5, 0, -16, 0.83],
    [0.33, 7.5, 4, 19, 1.01],
    [0.48, 4.5, 1.5, 9, 0.88],
    [0.63, -6.5, 6.5, -21, 1.02],
    [0.78, -3, 0, -10, 0.82],
    [0.9, -0.5, 0.5, -2, 1.02],
    home,
  ],
  hawkeye: [
    still,
    [0.18, -2.5, 0, -9, 0.91],
    [0.44, -4.5, 1.5, -13, 1.05],
    [0.51, 0.5, 2.5, 6, 1.02],
    [0.7, 1.5, 0, 3, 0.96],
    [0.86, 0.5, 0, 1, 0.99],
    home,
  ],
};

/** Compact, charming stationary tricks played while staying still on the desk. */
const trickMotion: Record<CompanionId, readonly Key[]> = {
  ember: [
    still,
    [0.18, -1.5, 0, -7, 0.9],
    [0.44, 1.5, 3.5, 8, 1.07],
    [0.68, -1, 0, -4, 0.92],
    [0.84, 0.5, 1, 2, 1.02],
    home,
  ],
  moon: [
    still,
    [0.22, 0, 0.5, -5, 0.96],
    [0.52, -1.5, 5.5, -7, 1.05],
    [0.78, 1.5, 3.5, 5, 1.01],
    home,
  ],
  moss: [
    still,
    [0.16, 0, 0, 0, 0.85],
    [0.36, -1.5, 5.5, -6, 1.09],
    [0.52, -0.5, 0, 0, 0.88],
    [0.72, 1.5, 3.5, 6, 1.05],
    [0.86, 0, 0, 0, 0.94],
    home,
  ],
  'blue-jelly': [
    still,
    [0.2, 0, 1, -7, 0.88],
    [0.5, 0, 8.5, 8, 1.1],
    [0.78, 0, 4, -4, 0.95],
    home,
  ],
  'spider-man': [
    still,
    [0.18, -2, 0, -10, 0.82],
    [0.42, 1, 4.5, 10, 1.06],
    [0.66, 2, 0, -6, 0.85],
    [0.84, 0.5, 0.5, 2, 1.02],
    home,
  ],
  'iron-man': [
    still,
    [0.18, 0, 0, 0, 0.93],
    [0.42, -1, 6.5, -4, 1.03],
    [0.68, 1.5, 7, 4, 1.01],
    [0.88, 0, 1.5, 0, 0.96],
    home,
  ],
  thor: [
    still,
    [0.2, -1, 0, -6, 0.94],
    [0.48, 0.5, 2.5, 5, 1.05],
    [0.72, 1, 0, -3, 0.93],
    home,
  ],
  hulk: [
    still,
    [0.2, 0, 0, -4, 0.84],
    [0.42, 0, 1.5, 4, 1.08],
    [0.58, 0, 0, -3, 0.8],
    [0.78, 0, 0.5, 2, 1.03],
    home,
  ],
  'captain-america': [
    still,
    [0.24, -1.5, 0, -8, 0.94],
    [0.54, 1.5, 1, 7, 1.04],
    [0.8, 0, 0, -2, 0.98],
    home,
  ],
  'black-widow': [
    still,
    [0.18, -2.5, 0, -11, 0.87],
    [0.46, 2.5, 2.5, 11, 1.04],
    [0.74, -1, 0, -5, 0.9],
    home,
  ],
  hawkeye: [
    still,
    [0.24, -2, 0, -7, 0.95],
    [0.58, -3, 0.5, -9, 1.03],
    [0.78, 0.5, 0, 3, 0.98],
    home,
  ],
};

function sampleKeys(keys: readonly Key[], t: number) {
  const clamped = clamp(Number.isFinite(t) ? t : 0);
  const index = keys.findIndex((key) => key[0] >= clamped);
  const a = keys[Math.max(0, index - 1)];
  const b = index < 0 ? home : keys[index];
  const u = a === b || index < 0 ? 1 : phase(clamped, a[0], b[0]);
  const ease = smootherstep(u);
  const mix = (start: number, end: number) => start + (end - start) * ease;
  return {
    x: mix(a[1], b[1]),
    lift: mix(a[2], b[2]),
    tilt: mix(a[3], b[3]),
    stretch: mix(a[4], b[4]),
  };
}

export function abilityPose(id: CompanionId, t: number) {
  return sampleKeys(motion[id], t);
}

export function trickPose(id: CompanionId, t: number) {
  return sampleKeys(trickMotion[id], t);
}

export type AbilityPose = ReturnType<typeof abilityPose>;

/** Apply around the feet, in the same 36-unit coordinate system as the effects. */
export function placeBody(
  ctx: CanvasRenderingContext2D,
  pose: AbilityPose,
  x: number,
  y: number,
  scale: number,
  facing: number,
) {
  ctx.translate(x + pose.x * scale * facing, y - pose.lift * scale);
  ctx.rotate((pose.tilt * facing * Math.PI) / 180);
  ctx.scale(1 / Math.sqrt(pose.stretch), pose.stretch);
  ctx.translate(-x, -y);
}
