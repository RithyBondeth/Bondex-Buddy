import Image from 'next/image';
import { memo } from 'react';
import { CardPet, useCardPreview } from './card-pet';
import { motion } from 'motion/react';
import { useCalmMotion } from './motion-preferences';
import { easeOut } from '@/lib/motion';
import { avengers } from '@/lib/companions';
import { abilityNames, trickNames } from '../../shared/abilities';
import './avengers-lineup.css';

export const AvengersLineup = memo(function AvengersLineup({
  onChoose,
  active,
}: {
  onChoose: (index: number) => void;
  active: string;
}) {
  const calm = useCalmMotion();
  const preview = useCardPreview();

  return (
    <section
      className="field-section avengers-lineup"
      id="avengers"
      aria-labelledby="avengers-title"
    >
      <div className="lineup-intro">
        <h2 id="avengers-title">
          Meet the <em>Avengers.</em>
        </h2>
        <p>
          Seven articulated heroes with blinking expressions, custom locomotion,
          stationary tricks, hover petting, and signature abilities.
        </p>
      </div>
      <ul className="lineup-panels">
        {avengers.map((hero, index) => (
          <motion.li
            key={hero.id}
            initial={calm ? false : { opacity: 0.65, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{
              duration: calm ? 0 : 0.52,
              ease: easeOut,
              delay: calm ? 0 : (index % 4) * 0.05,
            }}
            viewport={{ once: true, amount: 0.15 }}
            data-reveal
          >
            <a
              className="lineup-panel"
              {...preview.events(hero.id, hero.image)}
              data-pocket-theme={hero.id}
              href="#habitat-preview"
              aria-current={hero.id === active ? true : undefined}
              aria-label={`Preview ${hero.name} in the ${hero.habitat.label} habitat`}
              onClick={() => onChoose(index)}
            >
              <div className="lineup-frame" aria-hidden="true">
                <Image
                  className="lineup-scene"
                  src={hero.habitat.image}
                  alt=""
                  fill
                  sizes={
                    index === 0
                      ? '(max-width: 540px) 88vw, (max-width: 900px) 58vw, 650px'
                      : '(max-width: 540px) 44vw, (max-width: 900px) 30vw, 320px'
                  }
                />
                <span className="lineup-aura" />
                <span className="lineup-orbit" />
                <CardPet
                  className="lineup-sprite"
                  pet={hero}
                  active={preview.active === hero.id}
                />
              </div>
              <span className="lineup-caption">
                <strong>{hero.name}</strong>
                <small>
                  {abilityNames[hero.id]} · {trickNames[hero.id]}
                </small>
                <span className="lineup-arrow" aria-hidden="true">
                  [&gt;]
                </span>
              </span>
            </a>
          </motion.li>
        ))}
      </ul>
    </section>
  );
});
