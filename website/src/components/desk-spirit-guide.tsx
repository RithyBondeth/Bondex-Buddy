import Image from 'next/image';
import { memo } from 'react';
import { CardPet, useCardPreview } from './card-pet';
import { companions } from '@/lib/companions';
import { abilityNames, trickNames } from '../../shared/abilities';
import { Reveal } from './ui/reveal';

const habits = {
  'blue-jelly':
    'Glides smoothly through open air with undulating tentacles and a soft aqua glow. Performs Tide twirl while parked and Bubble bloom on tap.',
  ember:
    'Pads, gallops, pounces, and climbs screen edges with dedicated Focus, Tea Break, and Sleep poses, plus Tail flicker and Foxfire spiral.',
  moon: 'Prowls gracefully with a swaying tail, ear twitches, and perched holds. Traces Constellation dance overhead or floats in a Crescent drift.',
  moss: 'Gathers its hind legs into bouncy bunny hops with independent floppy ears and a bobbing sprout. Performs Sprout bounce and Wildflower bloom.',
} as const;

export const DeskSpiritGuide = memo(function DeskSpiritGuide({
  onChoose,
}: {
  onChoose: (index: number) => void;
}) {
  const preview = useCardPreview();
  return (
    <section
      className="field-section bestiary"
      id="companions"
      aria-labelledby="pets-title"
    >
      <Reveal>
        <p className="field-label">Companion field guide</p>
        <h2 id="pets-title">
          Meet the <em>desk spirits.</em>
        </h2>
        <p>
          Every companion brings its own roaming style, stay-still tricks,
          petting reactions, habitat artwork, and themed 6-tab pocket.
        </p>
      </Reveal>
      <div className="specimen-grid">
        {companions.map((pet, i) => (
          <Reveal key={pet.id} delay={i * 0.06}>
            <article
              className={'specimen specimen-' + pet.id}
              {...preview.events(pet.id, pet.image)}
            >
              <div className="specimen-scene">
                <Image
                  src={pet.habitat.image}
                  alt=""
                  fill
                  sizes="(max-width:700px) 90vw, (max-width:1060px) 44vw, 22vw"
                />
                <CardPet
                  className="specimen-pet"
                  pet={pet}
                  active={preview.active === pet.id}
                />
              </div>
              <div>
                <small>
                  {abilityNames[pet.id]} · {trickNames[pet.id]}
                </small>
                <h3>{pet.name}</h3>
                <p>{habits[pet.id]}</p>
                <a
                  className="specimen-preview"
                  href="#habitat-preview"
                  onClick={() => onChoose(i)}
                >
                  Visit {pet.name}’s habitat
                </a>
              </div>
            </article>
          </Reveal>
        ))}
      </div>
      <p className="roster-note">
        Prefer a superhero? The Avengers roster adds seven articulated
        companions — from Spider-Man’s spider-crawl and Web swing to Iron Man’s
        boot-jet flight and Hover scan. <a href="#avengers">Meet the team</a>
      </p>
    </section>
  );
});
