// The website's short tour (hosted site only): five steps, one short sentence each. It really places one order, so that a
// visitor sees both sides of it. "Start over" in the bar takes everything back.

import { driver } from 'driver.js';
import type { Driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { call, session } from '../client/api';
import { CANVAS } from './layout';
import { navigate } from './router';

const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));

/** Go to a page as one of the example people, and wait until `selector` is on it. */
async function visit(as: string, path: string, selector: string): Promise<void> {
  session.set(as);
  navigate(path);
  await wait(60);
  for (let i = 0; i < 100 && !document.querySelector(selector); i += 1) await wait(40);
}

let order = '';
async function orderDinner(): Promise<void> {
  if (order) return;
  session.set('u-sam');
  const r = await call('placeOrder', {
    slug: 'thai-basil',
    items: [{ dishId: 'd-1', qty: 2 }],
    note: '',
    address: { street: '12 Elm St', apartment: '', city: 'Springfield', state: 'IL', zip: '62701' },
    card: { number: '4242424242424242', expiry: '12 / 40', cvc: '123' },
  });
  if (!r.ok) throw new Error(r.banner ?? 'the order was refused');
  order = r.value.number;
}

const PAD_THAI = '[aria-label="Pad Thai"]';
const STEPS: { look: string; title: string; text: string; before?: () => Promise<void> }[] = [
  { look: '.brand', title: 'This is Forkful', text: 'A made-up food app. Nothing is real, so click anything.', before: () => visit('u-sam', '/', '.results a') },
  { look: '#act-as', title: 'Be anyone', text: 'Switch between customer, restaurant, courier and admin.' },
  { look: PAD_THAI, title: 'Order as a customer', text: 'Press Next, and Sam orders two of these.', before: () => visit('u-sam', '/r/thai-basil', PAD_THAI) },
  {
    look: '[data-tour="new-order"]',
    title: 'See it as the restaurant',
    text: 'The order is here at once. The other restaurant sees nothing.',
    before: async () => {
      await orderDinner();
      const row = `[aria-label="Order ${order}"]`;
      await visit('u-thai', '/restaurant/orders', row);
      document.querySelector(row)?.setAttribute('data-tour', 'new-order');
    },
  },
  { look: '#its-map', title: 'All of this is on one canvas', text: 'CueSpec Canvas shows every step, and who sees what.' },
];

let running: Driver | null = null;

export function stopTour(): void {
  running?.destroy();
  running = null;
}

export async function startTour(): Promise<void> {
  if (running) return;
  order = '';
  let at = 0;
  let busy = false;
  const box = driver({
    animate: false,
    allowClose: false, // there is a button for that
    allowKeyboardControl: false,
    overlayClickBehavior: 'none',
    overlayOpacity: 0.5,
    stagePadding: 6,
    popoverClass: 'tour-box',
    disableActiveInteraction: true,
    showProgress: true,
    progressText: '{{current}} of {{total}}',
    nextBtnText: 'Next →',
    prevBtnText: '← Back',
    doneBtnText: 'Open it',
    showButtons: ['next', 'previous'],
    onNextClick: () => void go(at + 1),
    onPrevClick: () => void go(at - 1),
    steps: STEPS.map((s, i) => ({
      element: s.look,
      popover: {
        title: s.title,
        description: s.text,
        ...(i === 0 ? { showButtons: ['next' as const] } : {}),
        onPopoverRender: (popover) => {
          const skip = document.createElement('button');
          skip.type = 'button';
          skip.className = 'link tour-skip';
          skip.textContent = i === STEPS.length - 1 ? 'Stay here' : 'Skip the tour';
          skip.addEventListener('click', stopTour);
          popover.footer.after(skip);
        },
      },
    })),
  });
  running = box;
  async function go(to: number): Promise<void> {
    if (busy || running !== box || to < 0) return;
    if (to >= STEPS.length) {
      stopTour();
      window.location.assign(CANVAS);
      return;
    }
    busy = true;
    try {
      await STEPS[to]!.before?.();
      if (running !== box) return;
      at = to;
      if (box.isActive()) box.moveTo(to);
      else box.drive(to);
    } catch (e) {
      console.error(e);
      stopTour();
    } finally {
      busy = false;
    }
  }
  await go(0);
}
