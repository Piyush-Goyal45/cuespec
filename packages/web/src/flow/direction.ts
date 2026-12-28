/**
 * WHICH WAY THE MAP RUNS. Vertical: steps go down, and the next section is below. Horizontal: steps go to the right, and so do
 * the sections. A project chooses it once ("direction" in manifest.json); on the website visitors can switch.
 * Everything that arranges or draws asks here, so the two can't get mixed up.
 */
export type Direction = 'vertical' | 'horizontal';

let now: Direction = 'vertical';
export const setDirection = (d: Direction): void => void (now = d);
export const across = (): boolean => now === 'horizontal';

/** Places somebody dragged things to are kept per direction: "web/checkout", and "across:web/checkout" for the horizontal map. */
export const placesPrefix = (canvas: string | null): string => `${across() ? 'across:' : ''}${canvas ?? ''}/`;
