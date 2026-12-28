/**
 * THE TUTORIALS — a short one and a long one, on the example. They run on a copy of their own ('tour' in lib/hosted.ts), so
 * they never touch what a visitor made. Visitors may move, type and delete in between: every step first puts the screen
 * into the state it talks about, and brings back what is gone.
 */
import { driver } from 'driver.js';
import type { Driver, PopoverDOM } from 'driver.js';
import 'driver.js/dist/driver.css';
import { useCompareStore } from '../store/compareStore';
import { sectionKey, splitId } from '../store/edits';
import { useGraphStore } from '../store/graphStore';
import { useSpaces } from '../store/spaces';
import { absolute, sizeOf } from '../store/view';
import { flyTo, flyToBox, theMap } from './flyTo';
import { useNotes } from './NotesPanel';
import { FULL, SHORT, STEPS_IN } from './tourSteps';
import type { StepName, TourStep } from './tourSteps';

interface Scene {
  /** What stays lit. The visitor can use everything in it, in every step. */
  look: string;
  /** Where the box goes: beside it, or, when a big part of the screen is lit, in a corner. */
  side: 'left' | 'right' | 'top' | 'bottom' | 'corner-left' | 'corner-right';
  /** The part the step is about, when more than that is lit. It gets a ring. */
  ring?: string;
  /** Get the screen ready (and fly there). */
  before: () => Promise<void> | void;
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FLY = 650;
const flight = () => (calm() ? 0 : FLY);
const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));
const G = () => useGraphStore.getState();
const C = () => useCompareStore.getState();
const card = (id: string) => `.react-flow__node[data-id="${id}"]`;
const on = (name: string) => `[data-tour="${name}"]`;

/** Wait for the screen, but never long: a visitor is waiting too. */
async function until(ready: () => boolean): Promise<void> {
  for (let i = 0; i < 60 && !ready(); i += 1) await wait(25);
}
const nodes = () => (C().open ? C().nodes : G().nodes);

async function fly(id: string, zoom = 0.95): Promise<void> {
  await until(() => nodes().some((n) => n.id === id && n.measured?.width));
  if (theMap.flow) id.startsWith('group__') ? flyToBox(theMap.flow, nodes(), id, flight()) : flyTo(theMap.flow, nodes(), id, zoom, flight());
  await wait(flight() + 40);
}
async function flyOut(): Promise<void> {
  await wait(120);
  void theMap.flow?.fitView({ padding: 0.08, duration: flight() });
  await wait(flight() + 40);
}
/** So close that every card with a colour can be read. */
async function flyToChanges(): Promise<void> {
  await wait(120);
  const changed = C().nodes.filter((n) => n.type === 'pm' && n.data.diff !== 'same').map((n) => ({ ...absolute(C().nodes, n.id), ...sizeOf(n) }));
  if (!changed.length) return flyOut();
  const [x, y] = [Math.min(...changed.map((c) => c.x)), Math.min(...changed.map((c) => c.y))];
  void theMap.flow?.fitBounds({ x, y, width: Math.max(...changed.map((c) => c.x + c.width)) - x, height: Math.max(...changed.map((c) => c.y + c.height)) - y }, { padding: 0.12, duration: flight() });
  await wait(flight() + 40);
}
/** Back to editing, on one section, with the card this step is about. A visitor who deleted it gets a fresh copy. */
async function editing(section: string, needs: string): Promise<void> {
  useNotes.setState({ open: false, editing: null });
  if (C().open) C().close();
  await G().setDirection('vertical', true); // where the boxes of the tutorial stand is made for this one
  if (G().activeCanvas !== 'web') await G().selectCanvas('web');
  const there = () => G().content?.docs[sectionKey('web', section)]?.graph.nodes.some((n) => n.id === splitId(needs).id);
  if (G().activeId !== section || G().viewMode !== 'single') await G().selectSection(section);
  if (!there()) {
    await useSpaces.getState().open('tour');
    await G().selectSection(section);
  }
  G().select(null);
}
async function show(name: string): Promise<void> {
  await until(() => document.querySelector(on(name)) !== null);
  document.querySelector(on(name))?.scrollIntoView({ block: 'center' });
  await wait(40);
}
/** The two versions the tutorials talk about, whatever was chosen or changed before. */
const BEFORE = 'kept:original';
const AFTER = 'kept:gift-cards';
async function comparing(): Promise<void> {
  useNotes.setState({ open: false, editing: null });
  if (G().direction !== 'vertical') await G().setDirection('vertical', true);
  if (!C().open) await C().start();
  if (C().from !== BEFORE || C().to !== AFTER || C().canvas !== 'web' || Object.keys(C().results).length === 0) {
    useCompareStore.setState({ canvas: 'web' });
    await C().chooseBoth(BEFORE, AFTER);
  }
  await until(() => !C().loading);
}

const PAY = 'checkout::co-pay';
const SOLD_OUT = 'menu::ms-do';
const REFUSED = 'checkout::co-end-declined';
const SCENES: Record<StepName, Scene> = {
  card: { look: card(PAY), side: 'left', before: async () => (await editing('checkout', PAY), await fly(PAY, 1.1)) },
  roles: { look: on('roles'), side: 'left', before: async () => (await editing('checkout', PAY), G().select(PAY), await show('roles')) },
  flow: { look: card('group__checkout::payment'), side: 'right', before: async () => (await editing('checkout', PAY), await fly('group__checkout::payment')) },
  endings: { look: card(REFUSED), side: 'left', before: async () => (await editing('checkout', REFUSED), await fly(REFUSED, 1)) },
  sections: { look: on('work'), ring: on('sections'), side: 'corner-right', before: () => editing('checkout', PAY) },
  whole: { look: on('map'), side: 'right', before: async () => (await editing('checkout', PAY), await G().setViewMode('all'), await flyOut()) },
  ways: { look: on('map'), ring: on('direction'), side: 'right', before: async () => (await editing('checkout', PAY), await G().setDirection('horizontal', true), await flyOut()) },
  apps: { look: on('work'), ring: on('maps'), side: 'corner-right', before: async () => (await editing('checkout', PAY), await G().setViewMode('all'), await flyOut()) },
  move: { look: on('map'), side: 'right', before: async () => (await editing('menu', SOLD_OUT), await fly(SOLD_OUT, 0.7)) },
  words: { look: on('work'), ring: on('what'), side: 'corner-left', before: async () => (await editing('menu', SOLD_OUT), await fly(SOLD_OUT, 0.9), G().select(SOLD_OUT), await show('what')) },
  add: { look: on('app'), ring: on('add'), side: 'corner-left', before: () => editing('menu', SOLD_OUT) }, // its menu needs the light too
  review: {
    look: on('work'),
    ring: on('review'),
    side: 'corner-left',
    before: async () => {
      const get = async () => (await editing('menu', SOLD_OUT), await fly(SOLD_OUT, 0.9), G().select(SOLD_OUT), await wait(60));
      await get();
      if (!document.querySelector(on('review'))) {
        await useSpaces.getState().open('tour'); // somebody pressed "Mark reviewed" already
        await get();
      }
      await show('review');
    },
  },
  notes: { look: on('notes'), side: 'left', before: async () => (await editing('menu', SOLD_OUT), useNotes.setState({ open: true, editing: null }), await show('notes')) },
  compare: { look: on('compare'), side: 'bottom', before: () => (useNotes.setState({ open: false, editing: null }), void (C().open && C().close())) },
  versions: { look: on('comparing'), ring: on('versions'), side: 'corner-right', before: comparing },
  changes: { look: on('comparing'), ring: on('changes'), side: 'corner-right', before: async () => (await comparing(), await C().showAll(false), await C().select(null), await C().show('gift-cards'), void (await wait(60))) },
  // two features that together have something new, changed, gone and the same, big enough to read
  result: { look: on('map2'), side: 'right', before: async () => (await comparing(), await C().select(null), await C().showAll(false), await C().show('checkout'), await C().show('order-handling', true), await flyToChanges()) },
  colours: { look: on('comparing'), ring: on('show-all'), side: 'corner-right', before: async () => (await comparing(), await C().select(null), await C().showAll(true), await flyOut()) },
};
const RING = 'data-tour-ring';
function ring(selector?: string): void {
  document.querySelectorAll(`[${RING}]`).forEach((e) => e.removeAttribute(RING));
  if (selector) document.querySelector(selector)?.setAttribute(RING, '');
}

let running: { driver: Driver; stop: () => void } | null = null;

export async function startTour(which: 'short' | 'full'): Promise<void> {
  running?.stop();
  const steps: TourStep[] = which === 'short' ? SHORT : FULL;
  await useSpaces.getState().open('tour');
  if (useSpaces.getState().current !== 'tour') return;

  let busy = false;
  let at = 0;
  const stop = () => {
    window.removeEventListener('keydown', onKey, true);
    unwatch();
    unwatchSet();
    document.body.classList.remove('tour-flying');
    ring();
    box.destroy();
    void G().setDirection(null); // the flows that open next run the way the visitor chose
    running = null;
  };
  const finish = () => {
    if (running?.driver !== box) return;
    stop();
    useNotes.setState({ open: false, editing: null });
    void useSpaces
      .getState()
      .open('example')
      .then(() => useSpaces.getState().ask(which === 'full' ? 'done-full' : 'done'));
  };
  const go = async (to: number) => {
    if (busy || running?.driver !== box || to < 0) return; // the clicks of an impatient visitor must not start two flights
    if (to >= steps.length) return finish();
    busy = true;
    ring();
    document.body.classList.add('tour-flying'); // no box and no shadow while the map is moving
    try {
      await SCENES[steps[to]!.name].before();
      if (running?.driver !== box) return;
      at = to;
      ring(SCENES[steps[to]!.name].ring);
      box.isActive() ? box.moveTo(to) : box.drive(to);
      await wait(40);
      if (box.isActive()) box.refresh();
    } catch (error: unknown) {
      useGraphStore.setState({ error: `The tutorial stopped: ${error instanceof Error ? error.message : String(error)}` });
      finish();
    } finally {
      busy = false;
      document.body.classList.remove('tour-flying');
    }
  };
  // "Press Compare": the visitor's own click is the next step
  const unwatch = useCompareStore.subscribe((now, before) => {
    if (now.open && !before.open && !busy && steps[at]!.name === 'compare') void go(at + 1);
  });
  // somebody uploads a file or wants CueSpec for their own app: then the tutorial makes room
  const unwatchSet = useSpaces.subscribe((now, before) => {
    if (running?.driver !== box) return;
    if (now.current !== 'tour') stop();
    else if (now.dialog && !before.dialog) {
      const { dialog } = now;
      stop();
      void useSpaces
        .getState()
        .open('example')
        .then(() => useSpaces.getState().ask(dialog));
    }
  });
  const onKey = (e: KeyboardEvent) => {
    const typing = e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);
    if (e.key === 'Escape') finish();
    else if (!typing && e.key === 'ArrowRight') void go(at + 1);
    else if (!typing && e.key === 'ArrowLeft') void go(at - 1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const link = (text: string, className: string, click: () => void) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: text, className });
    button.addEventListener('click', click);
    return button;
  };
  const extras = (popover: PopoverDOM, index: number) => {
    // the short one ends with the way to the full one
    if (index === steps.length - 1 && which === 'short') popover.footer.after(link(`Open the full tutorial (${STEPS_IN.full} steps): everything, in brief`, 'tour-more', () => void startTour('full')));
    if (index < steps.length - 1) popover.footer.after(link('Skip the tutorial', 'tour-skip', finish));
  };

  const box = driver({
    animate: false, // the map flies; the box itself needs no second journey
    allowClose: false, // a click beside the box must not end it: there is a button for that
    allowKeyboardControl: false,
    overlayClickBehavior: 'none',
    overlayColor: '#000',
    overlayOpacity: 0.55,
    stagePadding: 6,
    stageRadius: 8,
    popoverClass: 'tour-box',
    showProgress: true,
    progressText: '{{current}} of {{total}}',
    nextBtnText: 'Next →',
    prevBtnText: '← Back',
    doneBtnText: 'Done',
    showButtons: ['next', 'previous'],
    onNextClick: () => void go(at + 1),
    onPrevClick: () => void go(at - 1),
    steps: steps.map((s, i) => {
      const scene = SCENES[s.name];
      return {
        element: scene.look,
        popover: {
          title: s.title,
          description: s.text,
          ...(scene.side.startsWith('corner') ? { popoverClass: `tour-box tour-${scene.side}` } : { side: scene.side as 'left' | 'right' | 'top' | 'bottom', align: 'center' as const }),
          // beside the map there is room for a narrow box, so that nothing of the map is covered
          ...(scene.look.includes('"map') ? { popoverClass: 'tour-box tour-narrow' } : {}),
          ...(i === 0 ? { showButtons: ['next' as const] } : {}),
          onPopoverRender: (popover: PopoverDOM) => extras(popover, i),
        },
      };
    }),
  });
  running = { driver: box, stop };
  window.addEventListener('keydown', onKey, true);
  await go(0);
}
