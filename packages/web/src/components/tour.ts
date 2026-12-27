/**
 * THE TUTORIAL — a walk through the example, one small thing at a time. It runs on its own copy of the example ('tour' in
 * hosted.ts), so it always finds the cards it talks about and never touches what a visitor made.
 */
import { driver } from 'driver.js';
import type { Driver, PopoverDOM } from 'driver.js';
import 'driver.js/dist/driver.css';
import { useCompareStore } from '../store/compareStore';
import { useGraphStore } from '../store/graphStore';
import { useSpaces } from '../store/spaces';
import { flyTo, flyToBox, theMap } from './flyTo';
import { FORKFUL_SITE } from './FlowsMenu';
import { useNotes } from './NotesPanel';

interface Stop {
  title: string;
  text: string;
  /** What to look at. None = the middle of the screen. */
  look?: string;
  side?: 'left' | 'right' | 'top' | 'bottom';
  /** The visitor may click and type there. */
  tryIt?: boolean;
  /** Get the screen ready (and fly there). */
  before?: () => Promise<void> | void;
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));
const G = () => useGraphStore.getState();
const C = () => useCompareStore.getState();
const card = (id: string) => `.react-flow__node[data-id="${id}"]`;
const on = (name: string) => `[data-tour="${name}"]`;
const FLY = 900;

async function drawn(id: string): Promise<void> {
  // the card is on the screen and has been measured
  for (let i = 0; i < 100; i += 1) {
    const nodes = C().open ? C().nodes : G().nodes;
    if (!G().loading && !C().loading && nodes.some((n) => n.id === id && n.measured?.width)) return;
    await wait(30);
  }
}
async function fly(id: string, zoom = 0.95): Promise<void> {
  await drawn(id);
  const time = calm() ? 0 : FLY;
  const nodes = C().open ? C().nodes : G().nodes;
  if (theMap.flow) id.startsWith('group__') ? flyToBox(theMap.flow, nodes, id, time) : flyTo(theMap.flow, nodes, id, zoom, time);
  await wait(time + 60);
}
async function section(id: string): Promise<void> {
  if (C().open) C().close();
  if (G().viewMode !== 'single' || G().activeId !== id) await G().selectSection(id);
}
const nothingSelected = () => G().select(null);

const STOPS: Stop[] = [
  {
    title: 'Hello! 👋',
    text: `This is a map of everything an app must do. Let's walk through one together. It takes about three minutes.<br><br>Our app is <b>Forkful</b>. It brings food to your door. It is made up, but it has <a href="${FORKFUL_SITE}" target="_blank" rel="noreferrer">a real website</a> you can play with later.`,
    before: () => section('checkout'),
  },
  {
    title: 'This is a card',
    text: 'One card is one thing that a person does. Here, a hungry customer pays for dinner. That\'s it!',
    look: card('checkout::co-pay'),
    side: 'left',
    before: async () => {
      await section('checkout');
      nothingSelected();
      await fly('checkout::co-pay', 1.1);
    },
  },
  {
    title: 'Who sees what?',
    text: 'This is the magic part. When the customer pays, the restaurant must see the new order. And <b>another</b> restaurant must see nothing at all!<br><br>Every card says what each person should see. That is where problems love to hide.',
    look: on('roles'),
    side: 'left',
    before: async () => {
      await section('checkout');
      G().select('checkout::co-pay');
      await wait(80);
      document.querySelector(on('roles'))?.scrollIntoView({ block: 'center' });
      await wait(80);
    },
  },
  {
    title: 'Cards in a row make a flow',
    text: 'Follow the arrows, like a treasure map. A flow begins at the green <b>START</b> and stops at the red <b>END</b>.',
    look: card('group__checkout::payment'),
    side: 'right',
    before: async () => {
      await section('checkout');
      nothingSelected();
      await fly('group__checkout::payment');
    },
  },
  {
    title: 'Oh no, the card was refused!',
    text: 'Things don\'t always go well, so one flow can have several endings. Paying works: that is <b>v1.1</b>. The bank says no: that is <b>v1.2</b>. Same start, another end.',
    look: card('checkout::co-declined'),
    side: 'right',
    before: async () => {
      await section('checkout');
      await fly('checkout::co-declined', 1);
    },
  },
  {
    title: 'Each big thing gets a section',
    text: 'Signing up, the menu, paying: each one is a <b>section</b>, which means one feature of the app. Click a name and you see only that part.',
    look: on('sections'),
    side: 'right',
    before: () => section('checkout'),
  },
  {
    title: 'The whole app at once',
    text: 'Woosh! Now you see all sections together. (The button is <b>All sections</b>, at the top.) The lines show how one part leads to the next: first sign up, then order, then the kitchen starts cooking.',
    look: on('map'),
    side: 'right',
    before: async () => {
      if (C().open) C().close();
      nothingSelected();
      await G().setViewMode('all');
      await wait(350);
      void theMap.flow?.fitView({ padding: 0.1, duration: calm() ? 0 : FLY });
      await wait(calm() ? 50 : FLY);
    },
  },
  {
    title: 'A website and a phone app',
    text: 'The person who brings the food uses a phone app. It gets a map of its own, right here.',
    look: on('maps'),
    side: 'right',
  },
  {
    title: 'Moving around',
    text: 'Drag the empty space to move the map. Scroll to zoom. <b>Double-click a card</b> and you fly right to it.<br><br>Try it now, then press Next!',
    look: on('map'),
    side: 'right',
    tryIt: true,
    before: async () => {
      await section('menu');
      nothingSelected();
      await fly('menu::ms-do', 0.7);
    },
  },
  {
    title: 'Yellow means: please check me',
    text: 'AI can draw these cards for you. When it is not sure, it makes the card yellow and asks. <b>You</b> read it and decide. The AI draws, you are the boss.',
    look: on('review'),
    side: 'left',
    before: async () => {
      await section('menu');
      G().select('menu::ms-do');
      await wait(100);
      document.querySelector(on('review'))?.scrollIntoView({ block: 'center' });
      await wait(60);
    },
  },
  {
    title: 'Your turn: change some words',
    text: 'Click in this box and write anything you like. The card on the map changes while you type. This is only practice, so you can\'t break anything.',
    look: on('what'),
    side: 'left',
    tryIt: true,
    before: async () => {
      await section('menu');
      G().select('menu::ms-do');
      await wait(100);
      document.querySelector(on('what'))?.scrollIntoView({ block: 'center' });
      await wait(60);
    },
  },
  {
    title: 'Oops? Take it back',
    text: 'This arrow undoes the last thing you did. The other one does it again. The keys are Ctrl+Z and Ctrl+Y.',
    look: on('undo'),
    side: 'bottom',
    tryIt: true,
  },
  {
    title: 'Need more cards?',
    text: '<b>Add</b> gives you a new step, a new flow or a whole new section. To join two cards, pull a line from the little dot on one card to the other card.',
    look: on('add'),
    side: 'bottom',
  },
  {
    title: 'Notes, for rules and questions',
    text: 'Some things are not a step, like "every price must be exact". They live here, so that nobody forgets them.',
    look: on('notes'),
    side: 'left',
    before: async () => {
      await section('menu');
      nothingSelected();
      useNotes.setState({ open: true, editing: null });
      await wait(80);
    },
  },
  {
    title: 'What is different? 🔍',
    text: 'Forkful had an idea: gift cards! <b>Compare</b> puts the old map and the new map on top of each other. This list shows what changed: <b>green</b> is new, <b>blue</b> is changed, <b>red</b> is gone.',
    look: on('changes'),
    side: 'right',
    before: async () => {
      useNotes.setState({ open: false, editing: null });
      if (!C().open) await C().start();
      if (Object.keys(C().results).length === 0) return;
      await C().showAll(false);
      await C().select(null);
      await wait(100);
    },
  },
  {
    title: 'There it is!',
    text: 'Green, so this card is brand new: customers can buy a gift card. Click any change in the list and you fly to it.',
    look: card('gift-cards::gc-buy'),
    side: 'right',
    before: async () => {
      if (!C().open) await C().start();
      if (!C().nodes.some((n) => n.id === 'gift-cards::gc-buy')) await C().show('gift-cards');
      await wait(250);
      await fly('gift-cards::gc-buy', 1);
    },
  },
  {
    title: 'The colours tell the story',
    text: 'Tick <b>Show all sections</b> and you see the whole map. What stayed the same is grey. What changed has a colour.<br><br>So when an AI has worked on your app, you see at once what is different.',
    look: on('map2'),
    side: 'right',
    before: async () => {
      if (!C().open) await C().start();
      await C().select(null);
      await C().showAll(true);
      await wait(450);
      void theMap.flow?.fitView({ padding: 0.08, duration: calm() ? 0 : FLY });
      await wait(calm() ? 50 : FLY);
    },
  },
  {
    title: 'Your things live here',
    text: 'Open this menu for your own flows, this example, and this tutorial. Your work is kept in your browser all by itself. <b>Download</b> gives you a copy to keep or to share.',
    look: on('flows'),
    side: 'bottom',
    before: () => {
      if (C().open) C().close();
    },
  },
  {
    title: 'That\'s everything! 🎉',
    text: 'You can read a map, change it, and see what is different. Later, an AI agent can turn the same map into real tests for your app.<br><br>And if you like the night: the moon at the top right makes it dark.',
  },
];

let running: Driver | null = null;

/** The clicks of an impatient visitor must not start two flights at once. */
let busy = false;

export async function startTour(): Promise<void> {
  if (running) return;
  await useSpaces.getState().open('tour');
  if (useSpaces.getState().current !== 'tour') return;

  const finish = () => {
    if (!running) return;
    const old = running;
    running = null;
    document.body.classList.remove('tour-flying');
    window.removeEventListener('keydown', onKey, true);
    old.destroy();
    useNotes.setState({ open: false, editing: null });
    if (C().open) C().close();
    void useSpaces.getState().open('example').then(() => useSpaces.getState().ask('welcome'));
  };
  const go = async (to: number) => {
    if (busy || !running) return;
    if (to >= STOPS.length) return finish();
    if (to < 0) return;
    busy = true;
    document.body.classList.add('tour-flying'); // no box and no shadow while the map is moving
    try {
      await STOPS[to]!.before?.();
      if (!running) return;
      running.moveTo(to);
      await wait(60);
      running?.refresh();
    } catch (error: unknown) {
      useGraphStore.setState({ error: `The tutorial stopped: ${error instanceof Error ? error.message : String(error)}` });
      finish();
    } finally {
      busy = false;
      document.body.classList.remove('tour-flying');
    }
  };
  const onKey = (e: KeyboardEvent) => {
    const typing = e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);
    if (e.key === 'Escape') finish();
    else if (!typing && e.key === 'ArrowRight') void go((running?.getActiveIndex() ?? 0) + 1);
    else if (!typing && e.key === 'ArrowLeft') void go((running?.getActiveIndex() ?? 0) - 1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const addSkip = (popover: PopoverDOM, at: number) => {
    if (at === STOPS.length - 1) return;
    const skip = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Skip the tutorial', className: 'tour-skip' });
    skip.addEventListener('click', finish);
    popover.footer.before(skip);
  };

  running = driver({
    animate: false, // the map flies; the box itself needs no second journey
    allowClose: false, // a click beside the box must not end it: there is a button for that
    allowKeyboardControl: false,
    overlayColor: '#000',
    overlayOpacity: 0.55,
    stagePadding: 6,
    stageRadius: 8,
    popoverClass: 'tour-box',
    overlayClickBehavior: 'none',
    showProgress: true,
    progressText: '{{current}} of {{total}}',
    nextBtnText: 'Next →',
    prevBtnText: '← Back',
    doneBtnText: 'Make my own',
    showButtons: ['next', 'previous'],
    onNextClick: () => void go((running?.getActiveIndex() ?? 0) + 1),
    onPrevClick: () => void go((running?.getActiveIndex() ?? 0) - 1),
    steps: STOPS.map((s, i) => ({
      ...(s.look ? { element: s.look } : {}),
      disableActiveInteraction: !s.tryIt,
      popover: {
        title: s.title,
        description: s.text,
        ...(s.side ? { side: s.side } : {}),
        align: 'center' as const,
        ...(s.look?.includes('map') ? { popoverClass: 'tour-box tour-narrow' } : {}),
        ...(i === 0 ? { nextBtnText: 'Show me →', showButtons: ['next' as const] } : {}),
        onPopoverRender: (popover: PopoverDOM) => addSkip(popover, i),
      },
    })),
  });
  window.addEventListener('keydown', onKey, true);
  await STOPS[0]!.before?.();
  running?.drive(0);
}
