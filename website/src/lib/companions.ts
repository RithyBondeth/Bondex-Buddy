import { heroNames } from '../../shared/hero-motion';

export const companions = [
  {
    id: 'blue-jelly',
    name: 'Blue Jelly',
    species: 'The blue jellyfish',
    image: '/pets/blue-jelly.png',
    habitat: {
      id: 'tidepool',
      label: 'Blue Jelly’s tidepool',
      light: 'Filtered sunlight',
      image: '/habitat/blue-jelly-tidepool.webp',
    },
  },
  {
    id: 'ember',
    name: 'Ember',
    species: 'The ember fox',
    image: '/pets/idle.png',
    habitat: {
      id: 'garden',
      label: 'Ember’s cozy garden',
      light: 'Warm daylight',
      image: '/habitat/scenes/garden.webp',
    },
  },
  {
    id: 'moon',
    name: 'Moon',
    species: 'The moon cat',
    image: '/pets/moon-cat.png',
    habitat: {
      id: 'moonlight',
      label: 'Moon’s moonlit retreat',
      light: 'Soft moonlight',
      image: '/habitat/scenes/moonlight.webp',
    },
  },
  {
    id: 'moss',
    name: 'Moss',
    species: 'The moss bunny',
    image: '/pets/moss-bunny.png',
    habitat: {
      id: 'forest',
      label: 'Moss’s forest hideaway',
      light: 'Woodland daylight',
      image: '/habitat/scenes/forest.webp',
    },
  },
] as const;

export const avengers = (
  [
    {
      id: 'spider-man',
      scene: {
        id: 'neighborhood-roof',
        label: 'Neighborhood rooftop',
        light: 'City at dusk',
        ground: 35.7,
      },
    },
    {
      id: 'iron-man',
      scene: {
        id: 'armor-workshop',
        label: 'Armor workshop',
        light: 'Arc glow',
        ground: 27.1,
      },
    },
    {
      id: 'thor',
      scene: {
        id: 'skybridge',
        label: 'Skybridge',
        light: 'Above the clouds',
        ground: 37.8,
      },
    },
    {
      id: 'hulk',
      scene: {
        id: 'gamma-yard',
        label: 'Gamma test yard',
        light: 'Gamma glow',
        ground: 33.3,
      },
    },
    {
      id: 'captain-america',
      scene: {
        id: 'flight-deck',
        label: 'Hangar flight deck',
        light: 'Runway lights',
        ground: 11,
      },
    },
    {
      id: 'black-widow',
      scene: {
        id: 'ops-balcony',
        label: 'Stealth ops balcony',
        light: 'Night watch',
        ground: 39.1,
      },
    },
    {
      id: 'hawkeye',
      scene: {
        id: 'archery-deck',
        label: 'Woodland archery deck',
        light: 'Evening practice',
        ground: 36.7,
      },
    },
  ] as const
).map(({ scene, ...hero }) => ({
  ...hero,
  name: heroNames[hero.id],
  kind: 'hero' as const,
  image: `/pets/avengers/${hero.id}.png`,
  habitat: {
    ...scene,
    image: `/habitat/scenes/${scene.id}.webp`,
  },
}));

export type Companion = (typeof companions)[number] | (typeof avengers)[number];

export const repository = 'https://github.com/RithyBondeth/Bondex-Buddy';
