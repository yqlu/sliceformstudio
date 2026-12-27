import { createLucideIcon } from 'lucide-react';

/** A tile that turns, in the style of the other icons. Their own ones for turning look like loading a page again. */
export const TurnIcon = createLucideIcon({
  name: 'turn-tile',
  size: 24,
  node: [
    ['path', { d: 'M9 9.5 14.5 12.7v6.1L9 22l-5.5-3.2v-6.1Z', key: 'tile' }],
    ['path', { d: 'M12 3a8 8 0 0 1 8 8', key: 'way' }],
    ['path', { d: 'm17 8.5 3 3 3-3', key: 'tip' }],
  ],
});
