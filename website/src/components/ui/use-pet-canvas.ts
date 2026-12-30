'use client';

import { useEffect, useRef } from 'react';
import { petPose, type PetKind, type PetMood } from '@/lib/pet-animation';
import {
  TRICK_MS,
  abilityPose,
  abilityTime,
  placeBody,
  trickPose,
} from '../../../shared/abilities';
import { createHeroRig } from '../../../shared/hero-rig';
import {
  drawAbility,
  drawAmbientEffects,
  drawTrick,
} from '../../../shared/ability-effects';
import { createPetRenderer, PET_RESOLUTION } from '@/lib/pet-renderer';
import {
  heroPose,
  type HeroAction,
  type HeroId,
} from '../../../shared/hero-motion';

const heroMoods: Record<PetMood, HeroAction> = {
  idle: 'idle',
  working: 'working',
  break: 'break',
  sleeping: 'rest',
};

/** One small, capped Canvas loop. No React state changes on animation frames. */
export function usePetCanvas({
  kind,
  image,
  hero,
  mood,
  calm,
  playOnLoad = false,
}: {
  kind: PetKind;
  image: string;
  hero?: HeroId;
  mood: PetMood;
  calm: boolean;
  playOnLoad?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawOnce = useRef<(() => void) | null>(null);
  const hitTest = useRef<((x: number, y: number) => boolean) | null>(null);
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
    const host = root.current;
    const paper = canvas.current;
    const output = paper?.getContext('2d');
    if (!host || !paper || !output) return;
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = PET_RESOLUTION;
    const pen = sprite.getContext('2d');
    if (!pen) return;
    const id = kind === 'hero' ? hero : kind;
    if (!id) return;
    const scale = PET_RESOLUTION / 36;
    const pad = (paper.width - PET_RESOLUTION) / 2;
    const feet = (id === 'moss' ? 35 : hero ? 32 : 34) * scale;
    let inverse: DOMMatrix | undefined;
    let disposed = false;
    let visible = false;
    let frame = 0;
    let lastDraw = -Infinity;
    let performing = false;
    let elapsed = 0;
    let lastTime: number | null = null;
    let rig: ReturnType<typeof createHeroRig> | undefined;
    let paint: ReturnType<typeof createPetRenderer> = null;
    const source = new window.Image();
    const now = () => performance.now();

    const draw = (time: number) => {
      if (!paint || disposed) return;
      const state = behavior.current;
      const reactionAge = time - state.reactionAt;
      const trickAge = time - state.trickAt;
      const blissAge = time - state.blissAt;
      const perkAge = time - state.perkAt;
      const landingAge = time - state.landingAt;
      const walking = !calm && time < state.movingUntil;
      const swing = Math.sin(state.distance * Math.PI * 4);

      // Gently decay petting intensity when not actively stroking.
      if (
        calm ||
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
        calm,
      );
      const trickT =
        !calm && t === null && trickAge >= 0 && trickAge < TRICK_MS
          ? trickAge / TRICK_MS
          : null;
      const hasAmbient =
        !calm &&
        (state.petting > 0.12 ||
          (blissAge >= 0 && blissAge < 1100) ||
          (perkAge >= 0 && perkAge < 520) ||
          (landingAge >= 0 && landingAge < 520) ||
          state.dragging);
      performing = t !== null || trickT !== null || hasAmbient;

      const acting =
        t !== null
          ? abilityPose(id, t)
          : trickT !== null
            ? trickPose(id, trickT)
            : undefined;
      const happyLevel =
        calm || mood === 'sleeping'
          ? 0
          : Math.max(
              state.petting,
              blissAge >= 0 && blissAge < 1100 ? 1 - blissAge / 1100 : 0,
            );

      // Smooth landing bounce & petting squish.
      let squish = 1;
      let extraLift = 0;
      if (!calm) {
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

      const pose = petPose({
        kind,
        mood,
        elapsed,
        reactionAge,
        curious: state.curious,
        look: state.look,
        reduced: Boolean(calm),
      });
      if (happyLevel > 0.22 && mood !== 'sleeping') {
        pose.happy = true;
      }
      if (extraLift > 0 && !hero && !acting) {
        pose.lift += Math.round(extraLift);
      }
      if (walking && !hero) {
        const hop = kind === 'moss' ? Math.max(0, swing) : Math.abs(swing);
        if (kind === 'blue-jelly') pose.lift += Math.round(hop * 2);
        else pose.lift = Math.round(hop * (kind === 'moss' ? 8 : 3));
        pose.lean = Math.round(swing * 2);
      }
      if (!rig || (t === null && trickT === null && !walking))
        paint(
          pen,
          pose,
          hero
            ? heroPose(
                hero,
                walking ? 'walk' : heroMoods[mood],
                elapsed,
                calm,
                state.look,
              )
            : undefined,
          hero
            ? undefined
            : {
                elapsed,
                squish: acting ? 1 : squish,
                lookY: state.lookY,
                reduced: Boolean(calm),
                earTwitch:
                  !calm &&
                  mood !== 'sleeping' &&
                  (elapsed % 7200 < 220 || (perkAge >= 0 && perkAge < 260))
                    ? 2
                    : 0,
                tailWave:
                  !calm && mood !== 'sleeping'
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
              },
        );
      output.clearRect(0, 0, paper.width, paper.height);
      output.save();
      output.translate(pad, pad);
      if (!calm && state.facing < 0) {
        output.translate(PET_RESOLUTION, 0);
        output.scale(-1, 1);
      }
      output.imageSmoothingEnabled = false;
      if (acting && t !== null)
        drawAbility(
          output,
          id,
          t,
          acting,
          PET_RESOLUTION / 2,
          feet,
          scale,
          1,
          false,
        );
      else if (acting && trickT !== null)
        drawTrick(
          output,
          id,
          trickT,
          acting,
          PET_RESOLUTION / 2,
          feet,
          scale,
          1,
          false,
        );

      output.save();
      if (acting) placeBody(output, acting, PET_RESOLUTION / 2, feet, scale, 1);
      else if (!calm && hero && extraLift > 0) {
        output.translate(0, -extraLift);
      }
      inverse =
        acting || (!calm && state.facing < 0)
          ? output.getTransform().inverse()
          : undefined;
      if (rig && t !== null)
        rig(output, t, 0, 0, PET_RESOLUTION, 1, {
          elapsed,
          reduced: Boolean(calm),
        });
      else if (rig && trickT !== null)
        rig(output, 0, 0, 0, PET_RESOLUTION, 1, {
          elapsed,
          trickT,
          reduced: Boolean(calm),
        });
      else if (rig && walking)
        rig(output, 0, 0, 0, PET_RESOLUTION, 1, {
          stride: swing * 4,
          wall: 0,
          running: false,
          elapsed,
          reduced: Boolean(calm),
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
          reduced: Boolean(calm),
        });
      else output.drawImage(sprite, 0, 0);
      output.restore();

      if (acting && t !== null)
        drawAbility(
          output,
          id,
          t,
          acting,
          PET_RESOLUTION / 2,
          feet,
          scale,
          1,
          true,
        );
      else if (acting && trickT !== null)
        drawTrick(
          output,
          id,
          trickT,
          acting,
          PET_RESOLUTION / 2,
          feet,
          scale,
          1,
          true,
        );

      if (!calm) {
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
          PET_RESOLUTION / 2,
          feet - (acting ? 0 : extraLift),
          scale,
          1,
        );
      }

      output.restore();
    };
    const active = () => !disposed && visible && !document.hidden && !calm;
    const tick = (time: number) => {
      frame = 0;
      if (!active() || !paint) return;
      if (lastTime !== null) elapsed += Math.max(0, time - lastTime);
      lastTime = time;
      const interval = 1000 / (hero || performing ? 60 : 30);
      if (time - lastDraw >= interval) {
        draw(time);
        lastDraw = Number.isFinite(lastDraw)
          ? time - ((time - lastDraw) % interval)
          : time;
      }
      frame = requestAnimationFrame(tick);
    };
    const resume = () => {
      lastTime = null;
      if (active() && paint && !frame) frame = requestAnimationFrame(tick);
    };
    const suspend = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = null;
    };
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
    source.onload = () => {
      if (disposed) return;
      if (hero) rig = createHeroRig(hero, source);
      paint = createPetRenderer(source, kind, mood);
      if (!paint) return;
      const contains = paint.contains;
      hitTest.current = (x, y) => {
        if (!inverse) return contains(x, y);
        const point = inverse.transformPoint({
          x: pad + x * PET_RESOLUTION,
          y: pad + y * PET_RESOLUTION,
        });
        return contains(point.x / PET_RESOLUTION, point.y / PET_RESOLUTION);
      };
      if (playOnLoad) behavior.current.reactionAt = now();
      draw(now());
      host.dataset.petReady = 'true';
      resume();
    };
    // The original image remains visible if loading or Canvas setup fails.
    source.src = image;
    return () => {
      disposed = true;
      suspend();
      sight.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      source.onload = null;
      drawOnce.current = null;
      hitTest.current = null;
      delete host.dataset.petReady;
    };
  }, [kind, image, hero, mood, calm, playOnLoad]);
  return {
    root,
    canvas,
    drawOnce,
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
  };
}
