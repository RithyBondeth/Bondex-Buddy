'use client';

import Image from 'next/image';
import {
  startTransition,
  useEffect,
  useState,
  useReducer,
  type ReactNode,
} from 'react';
import { motion } from 'motion/react';
import {
  CompanionHabitat,
  HABITAT_DIMENSIONS,
  HABITAT_SIZES,
} from '@/components/companion-habitat';
import {
  createHabitatSelection,
  reduceHabitatSelection,
} from '@/lib/habitat-selection';
import { avengers, companions } from '@/lib/companions';
import { easeOut } from '@/lib/motion';
import { readPreference, writePreference } from '@/lib/local-preferences';
import { useCalmMotion } from '@/components/motion-preferences';
import { AppShowcase } from './app-showcase';
import { DeskSpiritGuide } from './desk-spirit-guide';
import { AvengersLineup } from './avengers-lineup';
import '../../shared/pocket-themes.css';
import { abilityNames, trickNames } from '../../shared/abilities';
import './companion-hero.css';

const roster = [...companions, ...avengers];
const avengersStart = companions.length;
const companionPreference = 'bondex-buddy.preview.companion.v1';

export function CompanionHero({
  children,
  releaseLabel,
}: {
  children: ReactNode;
  releaseLabel: string;
}) {
  const [habitat, dispatch] = useReducer(
    reduceHabitatSelection,
    roster.length,
    createHabitatSelection,
  );
  const selected = habitat.current;
  const loading = habitat.requested !== selected;
  const [showAvengers, setShowAvengers] = useState(false);
  const firstChoice = showAvengers ? avengersStart : 0;
  const choices = showAvengers ? avengers : companions;
  const [petMessage, setPetMessage] = useState<{
    pet: string;
    text: string;
  } | null>(null);
  const companion = roster[selected];
  const reduce = useCalmMotion();
  useEffect(() => {
    const saved = readPreference(companionPreference);
    const index = roster.findIndex(({ id }) => id === saved);
    if (index <= 0) return;
    startTransition(() => {
      setShowAvengers(index >= avengersStart);
      dispatch({ type: 'request', index });
    });
  }, []);
  const choose = (index: number) => {
    setPetMessage(null);
    dispatch({ type: 'request', index });
    writePreference(companionPreference, roster[index].id);
  };
  const switchRoster = (heroes: boolean) => {
    if (heroes === showAvengers) return;
    setShowAvengers(heroes);
    choose(heroes ? avengersStart : 0);
  };

  return (
    <>
      <section
        className="hero"
        aria-labelledby="hero-heading"
        data-pocket-theme={companion.id}
      >
        <div
          className="hero-stage"
          id="habitat-preview"
          role="region"
          tabIndex={-1}
          aria-label="Interactive companion habitat"
        >
          <div className="hero-copy">
            <p className="hero-eyebrow">
              <span aria-hidden="true" className="pixel-spark" /> 11 companions
              · local-first desktop toolkit
            </p>
            <h1 id="hero-heading">
              A little life
              <br />
              <span>on your desk.</span>
            </h1>
            <p className="hero-description">
              Smooth 60 fps pixel companions with stay-still petting &amp;
              tricks, a 6-tab modular pocket, and two-way alerts &amp; Quick Ask
              for your AI coding agents.
            </p>
            <div className="hero-actions">
              <a className="button button-primary" href="#get-the-app">
                {releaseLabel}
              </a>
              <a className="hero-demo" href="#showcase">
                <span aria-hidden="true">▶</span> Real app showcase
              </a>
            </div>
            <div className="hero-badges" aria-label="Core highlights">
              <span>60 fps stay-still actions</span>
              <span>6-tab pocket + ⌘K</span>
              <span>5 AI CLIs</span>
              <span>100% local</span>
            </div>
            <p className="platforms">
              macOS &amp; Windows · Native Tauri + Rust · Zero accounts or
              telemetry
            </p>
          </div>
          <div className="hero-habitat">
            <div className="habitat-preloads" aria-hidden="true">
              {roster.map((pet, index) => {
                if (index !== habitat.requested) return null;
                return (
                  <Image
                    key={`${pet.id}-${habitat.attempts[index]}`}
                    src={pet.habitat.image}
                    alt=""
                    {...HABITAT_DIMENSIONS}
                    sizes={HABITAT_SIZES}
                    loading="eager"
                    onLoad={() =>
                      dispatch({
                        type: 'loaded',
                        index,
                        attempt: habitat.attempts[index],
                      })
                    }
                    onError={() =>
                      dispatch({
                        type: 'failed',
                        index,
                        attempt: habitat.attempts[index],
                      })
                    }
                  />
                );
              })}
            </div>
            <CompanionHabitat
              companion={companion}
              loading={loading}
              onMessage={(pet, text) => setPetMessage({ pet, text })}
            />
            <div className="habitat-location">
              <span className="habitat-light">{companion.habitat.light}</span>
              <span className="habitat-title">{companion.habitat.label}</span>
            </div>
          </div>
        </div>
        <div className="habitat-dock">
          <div className="dock-heading">
            <h2>Choose your companion</h2>
            <div
              className="roster-switch"
              role="group"
              aria-label="Companion roster"
            >
              <button
                type="button"
                aria-pressed={!showAvengers}
                onClick={() => switchRoster(false)}
              >
                Desk spirits
              </button>
              <button
                type="button"
                aria-pressed={showAvengers}
                onClick={() => switchRoster(true)}
              >
                Avengers
              </button>
            </div>
          </div>
          <div className="habitat-controls">
            <div
              className={
                showAvengers ? 'pet-picker avengers-picker' : 'pet-picker'
              }
              role="group"
              aria-label="Preview a companion"
            >
              {choices.map((pet, i) => (
                <button
                  key={pet.id}
                  type="button"
                  aria-pressed={habitat.requested === firstChoice + i}
                  aria-label={
                    'species' in pet ? `${pet.name}, ${pet.species}` : pet.name
                  }
                  data-pocket-theme={pet.id}
                  onClick={() => choose(firstChoice + i)}
                  className="pet-choice"
                >
                  <Image
                    src={pet.image}
                    alt=""
                    width={40}
                    height={40}
                    unoptimized
                  />
                  <span className="pet-choice-name">{pet.name}</span>
                  {habitat.requested === firstChoice + i && (
                    <motion.span
                      className="choice-indicator"
                      layoutId="pet-choice-indicator"
                      transition={{
                        duration: reduce ? 0 : 0.38,
                        ease: easeOut,
                      }}
                    />
                  )}
                </button>
              ))}
            </div>
            <p className="pet-interaction-hint" role="status">
              {habitat.error !== null
                ? `${roster[habitat.error].name}’s scene couldn’t load. Choose them again to retry.`
                : loading
                  ? `Getting ${roster[habitat.requested].name}’s habitat ready…`
                  : petMessage?.pet === companion.id && petMessage.text
                    ? petMessage.text
                    : `Click ${companion.name} for ${abilityNames[companion.id]} · Shift+Click for ${trickNames[companion.id]} · Stroke to pet · Drag to move`}
            </p>
          </div>
        </div>
      </section>
      <AppShowcase
        companion={companion}
        roster={roster}
        activeIndex={selected}
        onSelectCompanion={(index) => {
          setShowAvengers(index >= avengersStart);
          choose(index);
        }}
      />
      {children}
      <DeskSpiritGuide
        onChoose={(index) => {
          setShowAvengers(false);
          choose(index);
        }}
      />
      <AvengersLineup
        active={companion.id}
        onChoose={(index) => {
          setShowAvengers(true);
          choose(avengersStart + index);
        }}
      />
    </>
  );
}
