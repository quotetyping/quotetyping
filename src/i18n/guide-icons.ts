import type { IconName } from '../components/Icon.astro';

const ICONS: Record<string, IconName> = {
  'how-to-learn-touch-typing': 'lessons',
  'finger-placement': 'hand',
  'typing-speed': 'speed',
  'accuracy-before-speed': 'practice',
  posture: 'chair',
  'how-long-does-it-take': 'clock',
  'keyboard-layouts': 'keyboard',
  'typing-in-other-scripts': 'letters',
};
export const guideIcon = (slug: string): IconName => ICONS[slug] ?? 'paper';
