import Image from 'next/image';
import { CardPet, useCardPreview } from './card-pet';
import { companions } from '@/lib/companions';
import { Reveal } from './ui/reveal';

const habits = {
  'blue-jelly':
    'Blue Jelly drifts through its tidepool. Tap it to send a bloom of bubbles upward.',
  ember:
    'Ember pads across the desktop, picks up speed, and braces its paws to climb. Click the fox to open its pocket.',
  moon: 'Moon takes low, measured steps. In the habitat, click the cat to trace a constellation and send a comet across it.',
  moss: 'Moss gathers its hind legs before each hop. Its signature bloom sends butterflies up through a patch of wildflowers.',
} as const;
export function DeskSpiritGuide({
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
          Watch your companion roam the screen edge. Each has its own way of
          moving, a habitat, and pocket colors.
        </p>
      </Reveal>
      <div className="specimen-grid">
        {companions.map((pet, i) => (
          <Reveal key={pet.id} delay={i * 0.06}>
            <article
              className={'specimen specimen-' + pet.id}
              {...preview.events(pet.id)}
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
                <small>{pet.species.replace(/^The /, '')}</small>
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
        Prefer a superhero? The Avengers roster adds seven companions, from
        Spider-Man’s web swing to Thor’s thunder call.{' '}
        <a href="#avengers">Meet the team</a>
      </p>
    </section>
  );
}
