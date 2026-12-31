import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Bondex Buddy',
    short_name: 'Bondex Buddy',
    description:
      'Animated 60 fps pixel desktop companions, a 6-tab modular developer pocket, and a two-way local AI agent bridge.',
    start_url: '/',
    display: 'standalone',
    background_color: '#070b13',
    theme_color: '#070b13',
    icons: [
      {
        src: '/pets/blue-jelly.png',
        sizes: '64x64',
        type: 'image/png',
      },
    ],
  };
}
