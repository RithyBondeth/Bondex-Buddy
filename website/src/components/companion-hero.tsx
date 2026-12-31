'use client';

import Image from 'next/image';
import {
  startTransition,
  useCallback,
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
import { isTinyPixelSprite, preloadPetImage } from '@/lib/pet-assets';
import { useCalmMotion } from '@/components/motion-preferences';
import { BrewInstallPill } from '@/components/brew-install-pill';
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
  downloadLabel,
  downloadHref,
}: {
  children: ReactNode;
  downloadLabel: string;
  downloadHref: string;
}) {
  const [habitat, dispatch] = useReducer(
    reduceHabitatSelection,
    roster.length,
    createHabitatSelection,
  );
  const selected = habitat.current;
  const loading = habitat.requested !== selected;
  const [showAvengers, setShowAvengers] = useState(false);
  const [warmIndex, setWarmIndex] = useState<number | null>(null);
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
    if (index > 0) {
      preloadPetImage(roster[index].image);
      startTransition(() => {
        setShowAvengers(index >= avengersStart);
        dispatch({ type: 'request', index });
      });
    }
    // Gently pre-decode the core desk spirits during idle time so switching is instant.
    const warmCoreSprites = () => {
      for (const spirit of companions) preloadPetImage(spirit.image);
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warmCoreSprites, { timeout: 1600 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(warmCoreSprites, 800);
    return () => window.clearTimeout(timer);
  }, []);

  const warmCompanion = useCallback((index: number) => {
    const target = roster[index];
    if (!target) return;
    preloadPetImage(target.image);
    setWarmIndex((prev) => (prev === index ? prev : index));
  }, []);

  const choose = useCallback((index: number) => {
    const target = roster[index];
    if (!target) return;
    preloadPetImage(target.image);
    setPetMessage(null);
    dispatch({ type: 'request', index });
    writePreference(companionPreference, target.id);
  }, []);

  const switchRoster = useCallback(
    (heroes: boolean) => {
      if (heroes === showAvengers) return;
      setShowAvengers(heroes);
      choose(heroes ? avengersStart : 0);
    },
    [choose, showAvengers],
  );

  const handlePetMessage = useCallback((pet: string, text: string) => {
    setPetMessage((prev) =>
      prev?.pet === pet && prev.text === text ? prev : { pet, text },
    );
  }, []);

  const handleShowcaseSelect = useCallback(
    (index: number) => {
      setShowAvengers(index >= avengersStart);
      choose(index);
    },
    [choose],
  );

  const handleSpiritSelect = useCallback(
    (index: number) => {
      setShowAvengers(false);
      choose(index);
    },
    [choose],
  );

  const handleAvengerSelect = useCallback(
    (index: number) => {
      setShowAvengers(true);
      choose(avengersStart + index);
    },
    [choose],
  );

  const preloadIndices: number[] = [];
  if (!habitat.loaded[habitat.requested]) {
    preloadIndices.push(habitat.requested);
  }
  if (
    warmIndex !== null &&
    warmIndex !== habitat.requested &&
    !habitat.loaded[warmIndex]
  ) {
    preloadIndices.push(warmIndex);
  }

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
              <a className="button button-primary" href={downloadHref} download>
                <span aria-hidden="true">↓</span> {downloadLabel}
              </a>
              <a className="hero-demo" href="#showcase">
                <span aria-hidden="true">▶</span> Real app showcase
              </a>
            </div>
            <div className="hero-install-brew">
              <BrewInstallPill compact />
              <span className="hero-install-note">
                Homebrew Cask · or{' '}
                <a href="#get-the-app">all download &amp; install options</a>
              </span>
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
              {preloadIndices.map((index) => {
                const pet = roster[index];
                const attempt = habitat.attempts[index];
                return (
                  <Image
                    key={`${pet.id}-${attempt}`}
                    src={pet.habitat.image}
                    alt=""
                    {...HABITAT_DIMENSIONS}
                    sizes={HABITAT_SIZES}
                    loading="eager"
                    ref={(img) => {
                      if (img && img.complete && img.naturalWidth > 0) {
                        dispatch({ type: 'loaded', index, attempt });
                      }
                    }}
                    onLoad={() => dispatch({ type: 'loaded', index, attempt })}
                    onError={() => dispatch({ type: 'failed', index, attempt })}
                  />
                );
              })}
            </div>
            <CompanionHabitat
              companion={companion}
              loading={loading}
              isInitial={selected === 0}
              onMessage={handlePetMessage}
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
                onPointerEnter={() => warmCompanion(0)}
                onClick={() => switchRoster(false)}
              >
                Desk spirits
              </button>
              <button
                type="button"
                aria-pressed={showAvengers}
                onPointerEnter={() => warmCompanion(avengersStart)}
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
              {choices.map((pet, i) => {
                const rosterIndex = firstChoice + i;
                const tinySprite = isTinyPixelSprite(pet.image);
                return (
                  <button
                    key={pet.id}
                    type="button"
                    aria-pressed={habitat.requested === rosterIndex}
                    aria-label={
                      'species' in pet
                        ? `${pet.name}, ${pet.species}`
                        : pet.name
                    }
                    data-pocket-theme={pet.id}
                    onPointerEnter={() => warmCompanion(rosterIndex)}
                    onFocus={() => warmCompanion(rosterIndex)}
                    onClick={() => choose(rosterIndex)}
                    className="pet-choice"
                  >
                    <Image
                      src={pet.image}
                      alt=""
                      width={40}
                      height={40}
                      sizes="40px"
                      quality={tinySprite ? undefined : 90}
                      unoptimized={tinySprite}
                    />
                    <span className="pet-choice-name">{pet.name}</span>
                    {habitat.requested === rosterIndex && (
                      <motion.span
                        className="choice-indicator"
                        layoutId="pet-choice-indicator"
                        transition={{
                          duration: reduce ? 0 : 0.3,
                          ease: easeOut,
                        }}
                      />
                    )}
                  </button>
                );
              })}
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
        onSelectCompanion={handleShowcaseSelect}
        onWarmCompanion={warmCompanion}
      />
      {children}
      <DeskSpiritGuide onChoose={handleSpiritSelect} />
      <AvengersLineup active={companion.id} onChoose={handleAvengerSelect} />
    </>
  );
}
