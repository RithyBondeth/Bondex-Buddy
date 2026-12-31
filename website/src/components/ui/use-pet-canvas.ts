'use client';

import { useEffect, useMemo, useRef } from 'react';
import { petPose, type PetKind, type PetMood } from '@/lib/pet-animation';
import {
  TRICK_MS,
  abilityPose,
  abilityTime,
  placeBody,
  trickPose,
  type AbilityPose,
} from '../../../shared/abilities';
import { createHeroRig } from '../../../shared/hero-rig';
import {
  drawAbility,
  drawAmbientEffects,
  drawTrick,
} from '../../../shared/ability-effects';
import {
  createHeroHitTest,
  createPetRenderer,
  PET_RESOLUTION,
} from '@/lib/pet-renderer';
import { getCachedPetImage, loadPetImage } from '@/lib/pet-assets';
import type { HeroId } from '../../../shared/hero-motion';

const FRAME_MS = 1000 / 60;
const FRAME_TOLERANCE = 1.5;
const DEG_TO_RAD = Math.PI / 180;

type HitTransform = {
  acting: AbilityPose | undefined;
  facing: number;
  extraLift: number;
  calm: boolean;
};

/** One small, capped 60 fps Canvas loop. No React state changes or DOMMatrix GC on animation frames. */
export function usePetCanvas({
  kind,
  image,
  hero,
  mood,
  calm,
  active = true,
  playOnLoad = false,
}: {
  kind: PetKind;
  image: string;
  hero?: HeroId;
  mood: PetMood;
  calm: boolean;
  active?: boolean;
  playOnLoad?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawOnce = useRef<(() => void) | null>(null);
  const hitTest = useRef<((x: number, y: number) => boolean) | null>(null);
  const calmRef = useRef(calm);
  const activeRef = useRef(active);
  const syncLoopRef = useRef<(() => void) | null>(null);
  const behavior = useRef({
    curious: false,
    look: 0,
    lookY: 0,
    reactionAt: -Infinity,
    trickAt: -Infinity,
    blissAt: -Infinity,
    perkAt: -Infinity,
    landingAt: -Infinity,
    petting: 0,
    lastStrokeX: 0,
    lastStrokeAt: -Infinity,
    lastStrokeDir: 0,
    strokeDist: 0,
    distance: 0,
    facing: 1,
    dragging: false,
    movingUntil: -Infinity,
  });

  useEffect(() => {
    calmRef.current = calm;
    activeRef.current = active;
    syncLoopRef.current?.();
  }, [calm, active]);

  useEffect(() => {
    const host = root.current;
    const paper = canvas.current;
    const output = paper?.getContext('2d');
    if (!host || !paper || !output) return;
    const id = kind === 'hero' ? hero : kind;
    if (!id) return;

    let sprite: HTMLCanvasElement | null = null;
    let pen: CanvasRenderingContext2D | null = null;
    if (!hero) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = PET_RESOLUTION;
      pen = sprite.getContext('2d');
      if (!pen) return;
    }

    const scale = PET_RESOLUTION / 36;
    const half = PET_RESOLUTION / 2;
    const pad = (paper.width - PET_RESOLUTION) / 2;
    const feet = (id === 'moss' ? 35 : hero ? 32 : 34) * scale;
    let hitState: HitTransform = {
      acting: undefined,
      facing: 1,
      extraLift: 0,
      calm: calmRef.current,
    };
    let disposed = false;
    let visible = false;
    let frame = 0;
    let lastDraw = -Infinity;
    let elapsed = 0;
    let lastTime: number | null = null;
    let ready = false;
    let rig: ReturnType<typeof createHeroRig> | undefined;
    let paint: ReturnType<typeof createPetRenderer> = null;
    const now = () => performance.now();

    const draw = (time: number) => {
      if (!ready || disposed) return;
      const isCalm = calmRef.current;
      const state = behavior.current;
      const reactionAge = time - state.reactionAt;
      const trickAge = time - state.trickAt;
      const blissAge = time - state.blissAt;
      const perkAge = time - state.perkAt;
      const landingAge = time - state.landingAt;
      const walking = !isCalm && time < state.movingUntil;
      const swing = Math.sin(state.distance * Math.PI * 4);

      // Gently decay petting intensity when not actively stroking.
      if (
        isCalm ||
        mood === 'sleeping' ||
        state.dragging ||
        time - state.lastStrokeAt > 260
      ) {
        state.petting = Math.max(0, state.petting * 0.92);
        if (state.petting < 0.01) state.petting = 0;
      }

      const t = abilityTime(
        elapsed,
        mood === 'sleeping' ? Infinity : reactionAge,
        mood === 'idle' &&
          !walking &&
          !state.dragging &&
          state.petting < 0.15 &&
          !(trickAge >= 0 && trickAge < TRICK_MS),
        isCalm,
      );
      const trickT =
        !isCalm && t === null && trickAge >= 0 && trickAge < TRICK_MS
          ? trickAge / TRICK_MS
          : null;

      const acting =
        t !== null
          ? abilityPose(id, t)
          : trickT !== null
            ? trickPose(id, trickT)
            : undefined;
      const happyLevel =
        isCalm || mood === 'sleeping'
          ? 0
          : Math.max(
              state.petting,
              blissAge >= 0 && blissAge < 1100 ? 1 - blissAge / 1100 : 0,
            );

      // Smooth landing bounce & petting squish.
      let squish = 1;
      let extraLift = 0;
      if (!isCalm) {
        if (state.dragging) {
          squish = 1.05 + Math.sin(time / 120) * 0.03;
          extraLift = 4 + Math.sin(time / 160) * 2;
        } else if (landingAge >= 0 && landingAge < 520) {
          const u = landingAge / 520;
          squish -= 0.18 * Math.exp(-u * 5.2) * Math.sin(u * Math.PI * 3.1);
          if (u > 0.25 && u < 0.72) {
            extraLift += Math.sin(((u - 0.25) / 0.47) * Math.PI) * 5;
          }
        } else if (blissAge >= 0 && blissAge < 900) {
          const u = blissAge / 900;
          extraLift += Math.sin(u * Math.PI) * 8;
        } else if (state.petting > 0.15) {
          squish =
            1 -
            state.petting * 0.06 +
            Math.sin(time / 145) * 0.03 * state.petting;
        }
      }

      if (!rig && paint && pen) {
        const pose = petPose({
          kind,
          mood,
          elapsed,
          reactionAge,
          curious: state.curious,
          look: state.look,
          reduced: isCalm,
        });
        if (happyLevel > 0.22 && mood !== 'sleeping') {
          pose.happy = true;
        }
        if (extraLift > 0 && !acting) {
          pose.lift += Math.round(extraLift);
        }
        if (walking) {
          const hop = kind === 'moss' ? Math.max(0, swing) : Math.abs(swing);
          if (kind === 'blue-jelly') pose.lift += Math.round(hop * 2);
          else pose.lift = Math.round(hop * (kind === 'moss' ? 8 : 3));
          pose.lean = Math.round(swing * 2);
        }
        paint(pen, pose, undefined, {
          elapsed,
          squish: acting ? 1 : squish,
          lookY: state.lookY,
          reduced: isCalm,
          earTwitch:
            !isCalm &&
            mood !== 'sleeping' &&
            (elapsed % 7200 < 220 || (perkAge >= 0 && perkAge < 260))
              ? 2
              : 0,
          tailWave:
            !isCalm && mood !== 'sleeping'
              ? Math.sin(elapsed / (state.petting > 0.15 ? 250 : 560)) *
                (3 + happyLevel * 1.5)
              : 0,
          blush: happyLevel,
          glow:
            t !== null
              ? 0.9
              : trickT !== null
                ? 0.65
                : happyLevel > 0.2
                  ? 0.55
                  : state.curious
                    ? 0.35
                    : 0.12,
        });
      }

      hitState = {
        acting,
        facing: state.facing,
        extraLift,
        calm: isCalm,
      };

      output.clearRect(0, 0, paper.width, paper.height);
      output.save();
      output.translate(pad, pad);
      if (!isCalm && state.facing < 0) {
        output.translate(PET_RESOLUTION, 0);
        output.scale(-1, 1);
      }
      output.imageSmoothingEnabled = false;
      if (acting && t !== null)
        drawAbility(output, id, t, acting, half, feet, scale, 1, false);
      else if (acting && trickT !== null)
        drawTrick(output, id, trickT, acting, half, feet, scale, 1, false);

      output.save();
      if (acting) placeBody(output, acting, half, feet, scale, 1);
      else if (!isCalm && hero && extraLift > 0) {
        output.translate(0, -extraLift);
      }

      if (rig && t !== null)
        rig(output, t, 0, 0, PET_RESOLUTION, 1, {
          elapsed,
          reduced: isCalm,
        });
      else if (rig && trickT !== null)
        rig(output, 0, 0, 0, PET_RESOLUTION, 1, {
          elapsed,
          trickT,
          reduced: isCalm,
        });
      else if (rig && walking)
        rig(output, 0, 0, 0, PET_RESOLUTION, 1, {
          stride: swing * 4,
          wall: 0,
          running: false,
          elapsed,
          reduced: isCalm,
        });
      else if (rig)
        rig(output, 0, 0, 0, PET_RESOLUTION, 1, {
          stride: 0,
          wall: 0,
          running: false,
          elapsed,
          lookX: state.curious ? state.look / 2 : 0,
          lookY: state.curious ? state.lookY : 0,
          happy: happyLevel,
          sleeping: mood === 'sleeping',
          working: mood === 'working',
          dragging: state.dragging,
          squish: acting ? 1 : squish,
          reduced: isCalm,
        });
      else if (sprite) output.drawImage(sprite, 0, 0);
      output.restore();

      if (acting && t !== null)
        drawAbility(output, id, t, acting, half, feet, scale, 1, true);
      else if (acting && trickT !== null)
        drawTrick(output, id, trickT, acting, half, feet, scale, 1, true);

      if (!isCalm) {
        drawAmbientEffects(
          output,
          id,
          {
            elapsed,
            petting: state.petting,
            blissAge,
            perkAge,
            startleAge: Infinity,
            landingAge,
            alertAge: Infinity,
            catchReady: false,
            running: false,
            flying: id === 'iron-man' && state.dragging,
            dragging: state.dragging,
          },
          half,
          feet - (acting ? 0 : extraLift),
          scale,
          1,
        );
      }

      output.restore();
    };

    const isRunning = () =>
      !disposed &&
      ready &&
      visible &&
      !document.hidden &&
      !calmRef.current &&
      activeRef.current;

    const suspend = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = null;
      lastDraw = -Infinity;
    };

    const tick = (time: number) => {
      frame = 0;
      if (!isRunning()) return;
      if (lastTime !== null) {
        elapsed += Math.min(100, Math.max(0, time - lastTime));
      }
      lastTime = time;
      if (time - lastDraw >= FRAME_MS - FRAME_TOLERANCE) {
        draw(time);
        lastDraw = Number.isFinite(lastDraw)
          ? Math.min(time, lastDraw + FRAME_MS)
          : time;
      }
      frame = requestAnimationFrame(tick);
    };

    const resume = () => {
      lastTime = null;
      if (isRunning() && !frame) frame = requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      if (isRunning()) {
        draw(now());
        resume();
      } else {
        suspend();
        if (ready && !disposed) draw(now());
      }
    };
    syncLoopRef.current = syncLoop;

    const onVisibility = () => {
      if (document.hidden) suspend();
      else resume();
    };
    const sight = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      if (visible) resume();
      else suspend();
    });
    sight.observe(host);
    document.addEventListener('visibilitychange', onVisibility);
    drawOnce.current = () => draw(now());

    const init = (source: HTMLImageElement) => {
      if (disposed) return;
      let contains: ((x: number, y: number) => boolean) | null = null;
      if (hero) {
        rig = createHeroRig(hero, source);
        contains = createHeroHitTest(source);
      } else {
        paint = createPetRenderer(source, kind, mood);
        contains = paint?.contains ?? null;
      }
      if (!contains) return;
      const baseContains = contains;
      hitTest.current = (x, y) => {
        let bx = x * PET_RESOLUTION;
        let by = y * PET_RESOLUTION;
        if (!hitState.calm && hitState.facing < 0) {
          bx = PET_RESOLUTION - bx;
        }
        const acting = hitState.acting;
        if (acting) {
          const rx = bx - (half + acting.x * scale);
          const ry = by - (feet - acting.lift * scale);
          const rad = acting.tilt * DEG_TO_RAD;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          const dx = rx * cos + ry * sin;
          const dy = -rx * sin + ry * cos;
          bx = half + dx * Math.sqrt(acting.stretch);
          by = feet + dy / acting.stretch;
        } else if (!hitState.calm && hero && hitState.extraLift > 0) {
          by += hitState.extraLift;
        }
        return baseContains(bx / PET_RESOLUTION, by / PET_RESOLUTION);
      };
      ready = true;
      if (playOnLoad) behavior.current.reactionAt = now();
      draw(now());
      host.dataset.petReady = 'true';
      resume();
    };

    const cached = getCachedPetImage(image);
    if (cached) {
      init(cached);
    } else {
      // The original image remains visible if loading or Canvas setup fails.
      void loadPetImage(image).then(init, () => {});
    }

    return () => {
      disposed = true;
      ready = false;
      suspend();
      sight.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      syncLoopRef.current = null;
      drawOnce.current = null;
      hitTest.current = null;
      delete host.dataset.petReady;
    };
  }, [kind, image, hero, mood, playOnLoad]);

  const controls = useMemo(
    () => ({
      contains: (x: number, y: number) => hitTest.current?.(x, y) ?? false,
      getBehavior: () => behavior.current,
      setCuriosity: (curious: boolean) => {
        const state = behavior.current;
        if (curious && !state.curious) {
          state.perkAt = performance.now();
        }
        state.curious = curious;
        if (!curious) {
          state.look = 0;
          state.lookY = 0;
          state.lastStrokeDir = 0;
          state.strokeDist = 0;
        }
      },
      lookAt: (look: number, lookY = 0) => {
        behavior.current.look = look;
        behavior.current.lookY = lookY;
      },
      strokeAt: (nx: number): boolean => {
        const state = behavior.current;
        const t = performance.now();
        const dx = nx - state.lastStrokeX;
        const absDx = Math.abs(dx);
        let blossomed = false;
        if (state.lastStrokeAt > 0 && absDx > 0.025 && absDx < 0.9) {
          const dir = Math.sign(dx);
          state.strokeDist += absDx;
          const reversed =
            state.lastStrokeDir !== 0 && dir !== state.lastStrokeDir;
          if (reversed && state.strokeDist > 0.12) {
            state.petting = Math.min(1, state.petting + 0.28);
            state.strokeDist = 0;
          } else {
            state.petting = Math.min(1, state.petting + absDx * 0.2);
          }
          state.lastStrokeDir = dir;
          if (state.petting >= 0.95 && t - state.blissAt > 2200) {
            state.blissAt = t;
            blossomed = true;
          }
        }
        state.lastStrokeX = nx;
        state.lastStrokeAt = t;
        return blossomed;
      },
      setDragging: (dragging: boolean) => {
        const state = behavior.current;
        if (state.dragging && !dragging) {
          state.landingAt = performance.now();
        }
        state.dragging = dragging;
      },
      step: (travel: number) => {
        if (!travel) return;
        behavior.current.distance += Math.abs(travel);
        behavior.current.facing = Math.sign(travel);
        behavior.current.movingUntil = performance.now() + 150;
      },
      startReaction: () => {
        behavior.current.reactionAt = performance.now();
        behavior.current.trickAt = -Infinity;
      },
      startTrick: () => {
        behavior.current.trickAt = performance.now();
        behavior.current.reactionAt = -Infinity;
      },
      startHeadPat: () => {
        const t = performance.now();
        behavior.current.petting = 0.9;
        behavior.current.blissAt = t;
        behavior.current.lastStrokeAt = t;
      },
    }),
    [],
  );

  return {
    root,
    canvas,
    drawOnce,
    ...controls,
  };
}
