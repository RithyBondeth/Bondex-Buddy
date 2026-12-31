'use client';

import Image from 'next/image';
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from 'react';
import { useCalmMotion } from '@/components/motion-preferences';
import { isTinyPixelSprite } from '@/lib/pet-assets';
import { REACTION_MS, type PetKind, type PetMood } from '@/lib/pet-animation';
import { PET_RESOLUTION } from '@/lib/pet-renderer';
import { cn } from '@/lib/utils';
import { usePetCanvas } from './use-pet-canvas';
import { TRICK_MS, abilityNames, trickNames } from '../../../shared/abilities';
import type { HeroId } from '../../../shared/hero-motion';

export type LivingPetAction = 'ability' | 'trick' | 'pat' | 'drop';
export type LivingPetHandle = {
  trigger: (kind: LivingPetAction) => void;
};

const greetings: Record<PetKind, string> = {
  ember: 'Oh, hello! Stroke across to pet, or click for Foxfire spiral.',
  moon: 'A sleepy hello. Stroke to pet or click for Constellation dance.',
  moss: 'You made a little friend. Stroke to pet or click for Wildflower bloom.',
  'blue-jelly':
    'Hello from the tidepool. Stroke to pet or tap for Bubble bloom.',
  hero: 'Ready when you are. Stroke to pet or click for signature move.',
};

export const LivingPet = memo(function LivingPet({
  kind,
  hero,
  name,
  image,
  mood = 'idle',
  className,
  eager = false,
  active = true,
  onMessage,
  moveBy,
  actionRef,
}: {
  kind: PetKind;
  hero?: HeroId;
  name: string;
  image: string;
  mood?: PetMood;
  className?: string;
  eager?: boolean;
  active?: boolean;
  onMessage?: (message: string) => void;
  moveBy?: (distance: number) => number;
  actionRef?: Ref<LivingPetHandle>;
}) {
  const calm = Boolean(useCalmMotion());
  const {
    root,
    canvas,
    drawOnce,
    getBehavior,
    setCuriosity,
    contains,
    lookAt,
    strokeAt,
    setDragging: setSpriteDragging,
    step,
    startReaction,
    startTrick,
    startHeadPat,
  } = usePetCanvas({
    kind,
    hero,
    image,
    mood,
    calm,
    active,
  });
  const hovered = useRef(false);
  const focused = useRef(false);
  const greeting = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismiss = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dropTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boundsRef = useRef<DOMRect | null>(null);
  const lastMessageRef = useRef<string | null>(null);
  const onMessageRef = useRef(onMessage);
  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);
  const [curious, setCurious] = useState(false);
  const companionId = hero ?? (kind === 'hero' ? 'ember' : kind);
  const ability = abilityNames[companionId];
  const trick = trickNames[companionId];
  const [celebrating, setCelebrating] = useState(false);
  const celebratingRef = useRef(false);
  const [statusNote, setStatusNote] = useState('');
  const press = useRef<{ id: number; x: number } | null>(null);
  const moved = useRef(false);
  const [dragging, setDragging] = useState(false);
  const hintId = useId();

  const emitMessage = useCallback((text: string) => {
    if (lastMessageRef.current === text) return;
    lastMessageRef.current = text;
    onMessageRef.current?.(text);
  }, []);

  useEffect(() => {
    const invalidateBounds = () => {
      boundsRef.current = null;
    };
    window.addEventListener('scroll', invalidateBounds, { passive: true });
    window.addEventListener('resize', invalidateBounds, { passive: true });
    return () => {
      window.removeEventListener('scroll', invalidateBounds);
      window.removeEventListener('resize', invalidateBounds);
      if (dismiss.current) clearTimeout(dismiss.current);
      if (greeting.current) clearTimeout(greeting.current);
      if (dropTimer.current) clearTimeout(dropTimer.current);
    };
  }, []);

  const announce = useCallback(
    (label: string, ms: number) => {
      celebratingRef.current = true;
      setCelebrating(true);
      setStatusNote(label);
      emitMessage(label);
      drawOnce.current?.();
      if (dismiss.current) clearTimeout(dismiss.current);
      dismiss.current = setTimeout(() => {
        celebratingRef.current = false;
        setCelebrating(false);
        setStatusNote('');
        emitMessage(getBehavior().curious ? greetings[kind] : '');
        dismiss.current = null;
      }, ms);
    },
    [drawOnce, emitMessage, getBehavior, kind],
  );

  useImperativeHandle(
    actionRef,
    () => ({
      trigger(action: LivingPetAction) {
        if (dropTimer.current) clearTimeout(dropTimer.current);
        if (action === 'ability') {
          startReaction();
          announce(
            mood === 'sleeping' ? 'Shh. Cozy dreams.' : ability,
            REACTION_MS,
          );
        } else if (action === 'trick') {
          startTrick();
          announce(mood === 'sleeping' ? 'Shh. Cozy dreams.' : trick, TRICK_MS);
        } else if (action === 'pat') {
          startHeadPat();
          announce('Feeling loved ♡', 1300);
        } else if (action === 'drop') {
          setSpriteDragging(true);
          setDragging(true);
          emitMessage('Holding on!');
          drawOnce.current?.();
          dropTimer.current = setTimeout(() => {
            setSpriteDragging(false);
            setDragging(false);
            announce('Soft landing!', 900);
            dropTimer.current = null;
          }, 560);
        }
      },
    }),
    [
      ability,
      announce,
      drawOnce,
      emitMessage,
      mood,
      setSpriteDragging,
      startHeadPat,
      startReaction,
      startTrick,
      trick,
    ],
  );

  const notify = () => {
    const isReacting =
      performance.now() - getBehavior().reactionAt < REACTION_MS;
    emitMessage(
      isReacting
        ? mood === 'sleeping'
          ? 'Shh. Cozy dreams.'
          : ability
        : getBehavior().curious
          ? greetings[kind]
          : '',
    );
  };
  const engage = () => {
    const engaged = hovered.current || focused.current;
    setCuriosity(engaged);
    setCurious(engaged);
    if (greeting.current) clearTimeout(greeting.current);
    if (engaged && !focused.current) greeting.current = setTimeout(notify, 200);
    else notify();
    drawOnce.current?.();
  };
  const readBounds = (target: HTMLButtonElement, force = false) => {
    if (force || !boundsRef.current) {
      boundsRef.current = target.getBoundingClientRect();
    }
    return boundsRef.current;
  };
  const isPointInPet = (bounds: DOMRect, clientX: number, clientY: number) => {
    const size = Math.min(bounds.width, bounds.height);
    if (!size) return false;
    return contains(
      (clientX - bounds.left - (bounds.width - size) / 2) / size,
      (clientY - bounds.top - (bounds.height - size) / 2) / size,
    );
  };
  const trackPointer = (
    event: React.PointerEvent<HTMLButtonElement>,
    refreshBounds = false,
  ) => {
    const held = press.current;
    if (moveBy && held?.id === event.pointerId) {
      const distance = event.clientX - held.x;
      if (moved.current || Math.abs(distance) >= 4) {
        if (!moved.current) {
          moved.current = true;
          setDragging(true);
          setSpriteDragging(true);
          hovered.current = false;
          engage();
        }
        held.x = event.clientX;
        boundsRef.current = null;
        step(moveBy(distance));
        return;
      }
    }
    if (event.pointerType === 'touch') return;
    const bounds = readBounds(event.currentTarget, refreshBounds);
    if (!bounds.width || !bounds.height) return;
    const inside = isPointInPet(bounds, event.clientX, event.clientY);
    if (inside) {
      const nx = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2;
      const ny = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2;
      lookAt(hero ? nx * 2 : nx, ny);
      if (!calm && mood !== 'sleeping') {
        const blossomed = strokeAt(nx);
        if (blossomed) {
          announce('Feeling loved ♡', 1300);
        } else if (getBehavior().petting > 0.32 && !celebratingRef.current) {
          emitMessage(`Purring happily · keep petting ${name}`);
        }
      }
    }
    if (inside !== hovered.current) {
      hovered.current = inside;
      engage();
    }
  };
  const triggerAbilityClick = () => {
    startReaction();
    announce(mood === 'sleeping' ? 'Shh. Cozy dreams.' : ability, REACTION_MS);
  };
  const triggerTrickClick = () => {
    startTrick();
    announce(mood === 'sleeping' ? 'Shh. Cozy dreams.' : trick, TRICK_MS);
  };
  const feedback = celebrating
    ? statusNote || (mood === 'sleeping' ? 'Shh. Cozy dreams.' : ability)
    : curious
      ? greetings[kind]
      : '';
  const tinySprite = isTinyPixelSprite(image);

  return (
    <div
      ref={root}
      className={cn('living-pet', className)}
      data-pet={kind}
      data-engaged={curious}
      data-draggable={Boolean(moveBy)}
      data-dragging={dragging}
      data-calm={Boolean(calm)}
      data-interaction={celebrating ? 'happy' : curious ? 'curious' : 'idle'}
    >
      <button
        type="button"
        className="living-pet-button"
        aria-label={`Interact with ${name}`}
        aria-describedby={hintId}
        onClick={(event) => {
          const onPet =
            event.detail === 0 ||
            (!moved.current &&
              isPointInPet(
                readBounds(event.currentTarget, true),
                event.clientX,
                event.clientY,
              ));
          if (onPet) {
            if (event.shiftKey || event.altKey) triggerTrickClick();
            else triggerAbilityClick();
          }
        }}
        onPointerDown={(event) => {
          moved.current = false;
          if (
            !moveBy ||
            event.button !== 0 ||
            !isPointInPet(
              readBounds(event.currentTarget, true),
              event.clientX,
              event.clientY,
            )
          )
            return;
          press.current = { id: event.pointerId, x: event.clientX };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onLostPointerCapture={() => {
          press.current = null;
          boundsRef.current = null;
          setDragging(false);
          setSpriteDragging(false);
        }}
        onKeyDown={(event) => {
          if (event.key.toLowerCase() === 't' && !event.repeat) {
            event.preventDefault();
            triggerTrickClick();
            return;
          }
          if (event.key.toLowerCase() === 'h' && !event.repeat) {
            event.preventDefault();
            startHeadPat();
            announce('Feeling loved ♡', 1300);
            return;
          }
          if (!moveBy || !['ArrowLeft', 'ArrowRight'].includes(event.key))
            return;
          event.preventDefault();
          boundsRef.current = null;
          step(moveBy(event.key === 'ArrowLeft' ? -16 : 16));
        }}
        onPointerEnter={(event) => trackPointer(event, true)}
        onPointerMove={(event) => trackPointer(event, false)}
        onPointerLeave={() => {
          boundsRef.current = null;
          if (hovered.current) {
            hovered.current = false;
            engage();
          }
        }}
        onFocus={(event) => {
          focused.current = event.currentTarget.matches(':focus-visible');
          engage();
        }}
        onBlur={() => {
          focused.current = false;
          engage();
        }}
      >
        <Image
          src={image}
          alt=""
          width={256}
          height={256}
          sizes="(max-width: 760px) 160px, 260px"
          quality={tinySprite ? undefined : 90}
          loading={eager ? 'eager' : 'lazy'}
          unoptimized={tinySprite}
          draggable={false}
          className="living-pet-fallback"
        />
        <canvas
          ref={canvas}
          width={PET_RESOLUTION * 3}
          height={PET_RESOLUTION * 3}
          aria-hidden="true"
        />
      </button>
      <span className="sr-only" id={hintId}>
        Click, tap, or press Enter to play {ability}. Shift-click or press T for{' '}
        {trick}. Stroke across {name} or press H to pet.{' '}
        {moveBy && 'Drag or use the left and right arrow keys to move.'}
      </span>
      {!onMessage && (
        <span className="pet-feedback" role="status">
          {feedback}
        </span>
      )}
    </div>
  );
});
