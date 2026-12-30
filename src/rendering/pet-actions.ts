import type { Mood } from '../engine/spirit';
import {
  ABILITY_MS,
  TRICK_MS,
  abilityNames,
  trickNames,
  type CompanionId,
} from '../../website/shared/abilities';

export interface PointerAttention {
  /** Normalized horizontal direction relative to pet center in [-1, 1]. */
  x: number;
  /** Normalized vertical direction relative to pet center in [-1, 1]. */
  y: number;
  /** True when cursor is directly over the pet sprite or close habitat area. */
  inside: boolean;
  /** True when cursor is within the nearby proximity halo (~180px). */
  near: boolean;
}

export interface PetActionFrame {
  gazeX: number;
  gazeY: number;
  proximity: number;
  petting: number;
  happy: number;
  blissAge: number;
  perkAge: number;
  startleAge: number;
  landingAge: number;
  alertAge: number;
  dragging: boolean;
  dragTilt: number;
  catchReady: boolean;
  abilityT: number | null;
  trickT: number | null;
  squish: number;
  lift: number;
  lean: number;
  statusLabel: string | null;
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));
const damp = (current: number, target: number, dt: number, tau: number) =>
  current + (target - current) * (1 - Math.exp(-dt / Math.max(1, tau)));

// Organic autonomous cycle (ms) when parked and calm: alternating stationary trick & full ability.
const IDLE_CYCLE_MS = 22_000;
const IDLE_TRICK_AT_MS = 5_800;
const IDLE_SECOND_TRICK_AT_MS = 12_600;
const IDLE_ABILITY_AT_MS = 18_200;

export class PetActionController {
  private pointer: PointerAttention | null = null;
  private lastPointerX = 0;
  private lastPointerAt = -Infinity;
  private lastStrokeDir = 0;
  private strokeDistance = 0;
  private lastNearAt = -Infinity;
  private wasNear = false;

  private gazeX = 0;
  private gazeY = 0;
  private proximity = 0;
  private petting = 0;
  private happy = 0;
  private dragTilt = 0;
  private targetDragTilt = 0;

  private dragging = false;
  private catchReady = false;
  private abilityAt = -Infinity;
  private trickAt = -Infinity;
  private blissAt = -Infinity;
  private perkAt = -Infinity;
  private startleAt = -Infinity;
  private landingAt = -Infinity;
  private alertAt = -Infinity;
  private blissCooldownUntil = -Infinity;
  private lastStepAt: number | null = null;

  constructor(private readonly onBliss?: () => void) {}

  setPointer(attention: PointerAttention | null, nowMs: number): void {
    const now = Number.isFinite(nowMs) ? nowMs : 0;
    if (!attention || !attention.near) {
      this.pointer = null;
      this.wasNear = false;
      this.lastStrokeDir = 0;
      this.strokeDistance = 0;
      return;
    }

    const x = clamp(Number.isFinite(attention.x) ? attention.x : 0, -1, 1);
    const y = clamp(Number.isFinite(attention.y) ? attention.y : 0, -1, 1);

    // Trigger an attentive greeting perk when the user approaches after being away.
    if (!this.wasNear) {
      this.wasNear = true;
      if (now - this.lastNearAt > 3200) {
        this.perkAt = now;
      }
      this.lastPointerX = x;
      this.lastPointerAt = now;
      this.lastStrokeDir = 0;
      this.strokeDistance = 0;
    }
    this.lastNearAt = now;

    const dt = Math.max(8, now - this.lastPointerAt);
    const dx = x - this.lastPointerX;
    const absDx = Math.abs(dx);
    const speed = absDx / dt; // normalized units per ms

    if (attention.inside && absDx > 0.015) {
      // A very fast whip across the pet triggers a playful reflex (e.g. Spider-Sense!).
      if (speed > 0.022 && absDx > 0.42 && now - this.startleAt > 2800) {
        this.startleAt = now;
      } else if (speed < 0.018 && now > this.blissCooldownUntil - 1200) {
        // Gentle back-and-forth rubbing over the pet builds petting bliss!
        const dir = Math.sign(dx);
        this.strokeDistance += absDx;
        const reversed = this.lastStrokeDir !== 0 && dir !== this.lastStrokeDir;
        if (reversed && this.strokeDistance > 0.09) {
          this.petting = clamp(this.petting + 0.24, 0, 1);
          this.strokeDistance = 0;
        } else {
          this.petting = clamp(this.petting + absDx * 0.18, 0, 1);
        }
        this.lastStrokeDir = dir;

        if (this.petting >= 0.96 && now >= this.blissCooldownUntil) {
          this.blissAt = now;
          this.blissCooldownUntil = now + 2600;
          this.onBliss?.();
        }
      }
    }

    this.lastPointerX = x;
    this.lastPointerAt = now;
    this.pointer = { x, y, inside: attention.inside, near: true };
  }

  setDragging(dragging: boolean, nowMs: number, tilt = 0): void {
    const now = Number.isFinite(nowMs) ? nowMs : 0;
    if (this.dragging && !dragging) {
      this.landingAt = now;
    }
    this.dragging = dragging;
    this.targetDragTilt = dragging ? clamp(tilt, -12, 12) : 0;
  }

  setCatchReady(ready: boolean): void {
    this.catchReady = ready;
  }

  triggerAbility(nowMs: number): void {
    const now = Number.isFinite(nowMs) ? nowMs : 0;
    this.abilityAt = now;
    this.trickAt = -Infinity;
  }

  triggerTrick(nowMs: number): void {
    const now = Number.isFinite(nowMs) ? nowMs : 0;
    if (now - this.abilityAt >= 0 && now - this.abilityAt < ABILITY_MS) return;
    this.trickAt = now;
  }

  triggerHeadPat(nowMs: number): void {
    const now = Number.isFinite(nowMs) ? nowMs : 0;
    this.petting = 0.85;
    this.blissAt = now;
    this.blissCooldownUntil = now + 1800;
    this.onBliss?.();
  }

  triggerAlert(nowMs: number): void {
    const now = Number.isFinite(nowMs) ? nowMs : 0;
    this.alertAt = now;
    this.perkAt = now;
  }

  reset(): void {
    this.pointer = null;
    this.wasNear = false;
    this.gazeX = 0;
    this.gazeY = 0;
    this.proximity = 0;
    this.petting = 0;
    this.happy = 0;
    this.dragTilt = 0;
    this.targetDragTilt = 0;
    this.dragging = false;
    this.catchReady = false;
    this.abilityAt = -Infinity;
    this.trickAt = -Infinity;
    this.blissAt = -Infinity;
    this.perkAt = -Infinity;
    this.startleAt = -Infinity;
    this.landingAt = -Infinity;
    this.alertAt = -Infinity;
    this.lastStepAt = null;
  }

  step(
    nowMs: number,
    context: {
      companion: CompanionId;
      mood: Mood;
      elapsedMs: number;
      roaming: boolean;
      pounceAgeMs?: number | null;
      reduced: boolean;
    },
  ): PetActionFrame {
    const now = Number.isFinite(nowMs) ? nowMs : 0;
    const elapsed = Number.isFinite(context.elapsedMs)
      ? Math.max(0, context.elapsedMs)
      : 0;
    const dt =
      this.lastStepAt === null ? 16 : clamp(now - this.lastStepAt, 0, 50);
    this.lastStepAt = now;

    if (context.reduced) {
      this.gazeX = 0;
      this.gazeY = 0;
      this.proximity = 0;
      this.petting = 0;
      this.happy = 0;
      this.dragTilt = 0;
      return {
        gazeX: 0,
        gazeY: 0,
        proximity: 0,
        petting: 0,
        happy: 0,
        blissAge: Infinity,
        perkAge: Infinity,
        startleAge: Infinity,
        landingAge: Infinity,
        alertAge: Infinity,
        dragging: false,
        dragTilt: 0,
        catchReady: false,
        abilityT: null,
        trickT: null,
        squish: 1,
        lift: 0,
        lean: 0,
        statusLabel: null,
      };
    }

    const sleeping = context.mood === 'Sleeping';
    const calmIdle =
      !context.roaming &&
      !this.dragging &&
      !this.catchReady &&
      context.mood === 'Idle';

    // Decay petting gently when the user stops rubbing.
    const strokeIdleMs = now - this.lastPointerAt;
    if (
      sleeping ||
      this.dragging ||
      !this.pointer?.inside ||
      strokeIdleMs > 260
    ) {
      this.petting = damp(this.petting, 0, dt, 420);
      if (this.petting < 0.01) this.petting = 0;
    }

    const targetProx = !sleeping && this.pointer?.near ? 1 : 0;
    const targetGazeX = !sleeping && this.pointer?.near ? this.pointer.x : 0;
    const targetGazeY = !sleeping && this.pointer?.near ? this.pointer.y : 0;

    this.proximity = damp(this.proximity, targetProx, dt, 130);
    this.gazeX = damp(this.gazeX, targetGazeX, dt, 110);
    this.gazeY = damp(this.gazeY, targetGazeY, dt, 120);
    this.dragTilt = damp(
      this.dragTilt,
      this.dragging ? this.targetDragTilt : 0,
      dt,
      90,
    );

    const blissAge = now - this.blissAt;
    const perkAge = sleeping ? Infinity : now - this.perkAt;
    const startleAge = sleeping ? Infinity : now - this.startleAt;
    const landingAge = now - this.landingAt;
    const alertAge = sleeping ? Infinity : now - this.alertAt;

    const targetHappy = sleeping
      ? 0
      : Math.max(
          this.petting,
          blissAge >= 0 && blissAge < 1200 ? 1 - blissAge / 1200 : 0,
          context.mood === 'Happy' ? 1 : 0,
        );
    this.happy = damp(this.happy, targetHappy, dt, 95);
    if (this.happy < 0.01) this.happy = 0;

    // Determine active signature ability or stationary micro-trick.
    let abilityT: number | null = null;
    let trickT: number | null = null;

    const manualAbilityAge = now - this.abilityAt;
    const manualTrickAge = now - this.trickAt;

    if (manualAbilityAge >= 0 && manualAbilityAge < ABILITY_MS) {
      abilityT = manualAbilityAge / ABILITY_MS;
    } else if (
      context.pounceAgeMs !== null &&
      context.pounceAgeMs !== undefined &&
      context.pounceAgeMs >= 0 &&
      context.pounceAgeMs < ABILITY_MS
    ) {
      abilityT = context.pounceAgeMs / ABILITY_MS;
    } else if (
      context.mood === 'Happy' &&
      elapsed >= 0 &&
      elapsed < ABILITY_MS
    ) {
      abilityT = elapsed / ABILITY_MS;
    } else if (manualTrickAge >= 0 && manualTrickAge < TRICK_MS) {
      trickT = manualTrickAge / TRICK_MS;
    } else if (
      calmIdle &&
      this.petting < 0.12 &&
      !(blissAge >= 0 && blissAge < 1200)
    ) {
      // Autonomous stationary life when parked & idle: two subtle tricks + one full showcase per 22s cycle!
      const phase = elapsed % IDLE_CYCLE_MS;
      const recentlyInteracted =
        manualAbilityAge < ABILITY_MS + 2000 ||
        manualTrickAge < TRICK_MS + 1400;
      if (!recentlyInteracted) {
        if (
          phase >= IDLE_ABILITY_AT_MS &&
          phase < IDLE_ABILITY_AT_MS + ABILITY_MS
        ) {
          abilityT = (phase - IDLE_ABILITY_AT_MS) / ABILITY_MS;
        } else if (
          phase >= IDLE_TRICK_AT_MS &&
          phase < IDLE_TRICK_AT_MS + TRICK_MS
        ) {
          trickT = (phase - IDLE_TRICK_AT_MS) / TRICK_MS;
        } else if (
          phase >= IDLE_SECOND_TRICK_AT_MS &&
          phase < IDLE_SECOND_TRICK_AT_MS + TRICK_MS
        ) {
          trickT = (phase - IDLE_SECOND_TRICK_AT_MS) / TRICK_MS;
        }
      }
    }

    // Compose smooth, juicy squash-and-stretch, micro-lift, and lean!
    let squish = 1;
    let lift = 0;
    let lean = this.gazeX * this.proximity * (0.8 + this.petting * 1.4);

    if (this.dragging) {
      squish = 1.05 + Math.sin(now / 120) * 0.03;
      lift = 3 + Math.sin(now / 160) * 1.5;
    } else if (landingAge >= 0 && landingAge < 520) {
      // Crisp elastic landing squash -> overshoot rebound -> settle!
      const u = landingAge / 520;
      const dampOsc = Math.exp(-u * 5.2) * Math.sin(u * Math.PI * 3.1);
      squish += -0.18 * dampOsc;
      if (u > 0.25 && u < 0.72) {
        const hopU = (u - 0.25) / 0.47;
        lift += Math.sin(hopU * Math.PI) * 2.5;
      }
    } else if (blissAge >= 0 && blissAge < 900) {
      const u = blissAge / 900;
      const hop = Math.sin(u * Math.PI);
      lift += hop * 5.5;
      squish += u < 0.16 ? -0.12 * Math.sin((u / 0.16) * Math.PI) : 0.07 * hop;
    } else if (startleAge >= 0 && startleAge < 520) {
      const u = startleAge / 520;
      const jump = Math.sin(u * Math.PI);
      squish += u < 0.22 ? -0.11 * Math.sin((u / 0.22) * Math.PI) : 0.08 * jump;
      lift += jump * 3.2;
    } else if (perkAge >= 0 && perkAge < 420) {
      const u = perkAge / 420;
      squish += 0.06 * Math.sin(u * Math.PI);
      lift += Math.sin(u * Math.PI) * 1.5;
    } else if (this.catchReady) {
      squish = 0.93 + Math.sin(now / 160) * 0.03;
      lift = Math.max(0, Math.sin(now / 160)) * 2.2;
    } else if (this.petting > 0.15) {
      const purr = Math.sin(now / 145);
      squish = 1 - this.petting * 0.06 + purr * 0.03 * this.petting;
      lean += purr * 0.9 * this.petting;
    }

    // Friendly status label when performing an active interactive action.
    let statusLabel: string | null = null;
    if (this.dragging) statusLabel = 'Holding on!';
    else if (blissAge >= 0 && blissAge < 1200) statusLabel = 'Feeling loved';
    else if (this.petting > 0.35) statusLabel = 'Purring happily';
    else if (
      abilityT !== null &&
      manualAbilityAge >= 0 &&
      manualAbilityAge < ABILITY_MS
    )
      statusLabel = abilityNames[context.companion];
    else if (
      trickT !== null &&
      manualTrickAge >= 0 &&
      manualTrickAge < TRICK_MS
    )
      statusLabel = trickNames[context.companion];

    return {
      gazeX: this.gazeX,
      gazeY: this.gazeY,
      proximity: this.proximity,
      petting: this.petting,
      happy: this.happy,
      blissAge,
      perkAge,
      startleAge,
      landingAge,
      alertAge,
      dragging: this.dragging,
      dragTilt: this.dragTilt,
      catchReady: this.catchReady,
      abilityT,
      trickT,
      squish: clamp(squish, 0.78, 1.18),
      lift: Math.max(0, lift),
      lean,
      statusLabel,
    };
  }
}
