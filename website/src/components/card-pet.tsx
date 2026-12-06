'use client';

import Image from 'next/image';
import { useState, type PointerEvent } from 'react';
import type { Companion } from '@/lib/companions';
import { PET_RESOLUTION } from '@/lib/pet-renderer';
import { useCalmMotion } from './motion-preferences';
import { usePetCanvas } from './ui/use-pet-canvas';

export function useCardPreview() {
  const calm = useCalmMotion();
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  return {
    active: calm ? null : (hovered ?? focused),
    events: (id: string) => ({
      onPointerEnter: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType === 'mouse') setHovered(id);
      },
      onPointerLeave: () => setHovered(null),
      onFocus: () => setFocused(id),
      onBlur: () => setFocused(null),
    }),
  };
}

function CardPerformance({ pet }: { pet: Companion }) {
  const { root, canvas } = usePetCanvas({
    kind: 'kind' in pet ? pet.kind : pet.id,
    hero: 'kind' in pet ? pet.id : undefined,
    image: pet.image,
    mood: 'idle',
    calm: false,
    playOnLoad: true,
  });
  return (
    <div ref={root} className="card-performance">
      <canvas
        ref={canvas}
        width={PET_RESOLUTION * 3}
        height={PET_RESOLUTION * 3}
      />
    </div>
  );
}

export function CardPet({
  pet,
  active,
  className,
}: {
  pet: Companion;
  active: boolean;
  className: string;
}) {
  return (
    <div className={className + ' card-pet'} aria-hidden="true">
      <Image src={pet.image} alt="" width={128} height={128} unoptimized />
      {active && <CardPerformance pet={pet} />}
    </div>
  );
}
