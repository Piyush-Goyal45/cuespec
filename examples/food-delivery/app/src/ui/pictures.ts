// Small flat drawings of food, so that the site doesn't look empty. Decoration only: hidden from screen readers and tests.

const BOWL = `<ellipse cx="60" cy="40" rx="37" ry="9" fill="#fff6e3"/>
  <path d="M30 39c6-9 12 4 18-4s11 5 18-3 11 4 16-2 8 4 8 9" fill="none" stroke="#f2b544" stroke-width="5" stroke-linecap="round"/>
  <path d="M44 33c3-6 9-7 12-3-3 5-8 6-12 3zM70 32c2-6 8-8 12-5-2 5-7 7-12 5z" fill="#5a9a4a"/><circle cx="62" cy="33" r="4" fill="#e4572e"/>
  <path d="M22 41h76c0 19-13 31-28 33v3H50v-3C35 72 22 60 22 41z" fill="#c8402b"/><path d="M26 50h68" stroke="#fff6e3" stroke-width="2.5" stroke-dasharray="5 5"/>
  <path d="M76 34 104 8M82 36l28-22" stroke="#7a4b2a" stroke-width="3" stroke-linecap="round"/>`;
const CURRY = `<ellipse cx="60" cy="43" rx="40" ry="12" fill="#2f5d50"/><ellipse cx="60" cy="41" rx="33" ry="8.5" fill="#a9c46c"/>
  <path d="M44 40c4-8 13-8 15-2-4 6-11 7-15 2z" fill="#3f7d45"/><circle cx="72" cy="40" r="4" fill="#e4572e"/><circle cx="64" cy="44" r="3" fill="#fff6e3"/><circle cx="50" cy="45" r="2.5" fill="#fff6e3"/>
  <path d="M20 44h80c-2 17-17 28-40 28S22 61 20 44z" fill="#3c7566"/><path d="M46 22c-4-5 4-7 0-12M60 20c-4-5 4-7 0-12M74 22c-4-5 4-7 0-12" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>`;
const PIZZA = `<path d="M24 20c22-14 52-14 74 0L61 78z" fill="#f6c453"/><path d="M22 23c23-16 55-16 78 0" fill="none" stroke="#c77b3a" stroke-width="8" stroke-linecap="round"/>
  <circle cx="49" cy="33" r="6.5" fill="#d6402b"/><circle cx="72" cy="35" r="6.5" fill="#d6402b"/><circle cx="60" cy="54" r="6" fill="#d6402b"/><path d="M58 38c3-5 8-4 9 0-3 4-7 4-9 0zM52 47c2-3 6-3 7 0-2 3-5 3-7 0z" fill="#4d8b3f"/>`;
const ROLLS = `<ellipse cx="60" cy="62" rx="44" ry="12" fill="#fff"/><ellipse cx="60" cy="60" rx="36" ry="8.5" fill="#eef1ea"/>
  <g stroke="#b9772f" stroke-width="2"><rect x="28" y="42" width="52" height="15" rx="7.5" fill="#e5a24d"/><rect x="42" y="46" width="52" height="15" rx="7.5" fill="#efb263"/><rect x="34" y="30" width="50" height="15" rx="7.5" fill="#f3bd73"/></g>
  <path d="M46 34l6 7M58 34l6 7M56 50l6 7M68 50l6 7" stroke="#c98a3e" stroke-width="2.5" stroke-linecap="round"/><path d="M84 40c6-6 13-3 14 2-5 5-11 4-14-2z" fill="#5a9a4a"/>`;
const CUP = `<path d="M40 26h40l-5 50H45z" fill="#fff"/><path d="M42 40h36l-3.6 36H45.6z" fill="#e98a3a"/><path d="M36 22h48v7H36z" fill="#c8402b"/><path d="M64 22 72 4" stroke="#3c7566" stroke-width="4" stroke-linecap="round"/><rect x="50" y="46" width="9" height="9" rx="2" fill="#fff" opacity=".55"/><rect x="61" y="54" width="9" height="9" rx="2" fill="#fff" opacity=".55"/>`;
const PLATE = `<circle cx="60" cy="42" r="33" fill="#fff"/><circle cx="60" cy="42" r="23" fill="#f1ede2"/><path d="M47 44c2-12 16-15 25-7 5 9-3 17-13 17-7 0-12-4-12-10z" fill="#d9853b"/><path d="M44 34c4-6 11-6 13-1-3 5-10 6-13 1z" fill="#5a9a4a"/>
  <path d="M15 18v14c0 4 3 6 5 6v28M20 18v14M25 18v14c0 4-2 6-5 6M103 66V18c-7 3-9 14-8 24h8" fill="none" stroke="#6f6553" stroke-width="3" stroke-linecap="round"/>`;

const BY_WORD: [RegExp, string, string][] = [
  [/pizza|margherita|slice|calzone/i, PIZZA, 'sun'],
  [/curry|soup|stew|dal/i, CURRY, 'leaf'],
  [/roll|bread|starter/i, ROLLS, 'sea'],
  [/tea|coffee|juice|lemonade|cola|water|drink|shake/i, CUP, 'sea'],
  [/noodle|pad|thai|ramen|pasta|spaghetti/i, BOWL, 'sun'],
];
const COLOURS = ['sun', 'leaf', 'sea', 'rose'];

/** A picture that fits the name of a dish or a restaurant; a plate when nothing fits. */
export function picture(name: string): HTMLElement {
  const known = BY_WORD.find(([word]) => word.test(name));
  const colour = known?.[2] ?? COLOURS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % COLOURS.length]!;
  return draw(known?.[1] ?? PLATE, `picture ${colour}`);
}

export const heroPicture = (): HTMLElement => draw(BOWL, 'hero-picture');

function draw(shapes: string, className: string): HTMLElement {
  const box = document.createElement('div');
  box.className = className;
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<svg viewBox="0 0 120 84">${shapes}</svg>`;
  return box;
}
