import { FORKFUL } from '../lib/api';

/**
 * WHAT THE TUTORIALS SAY. The short one gets one short sentence per step: people give it about one second. The full one is for
 * who wants to know more, so it may talk a little.
 * How the map moves for a step is in tour.ts, by the step's name.
 */
export type StepName =
  | 'card' | 'roles' | 'flow' | 'endings' | 'sections' | 'whole' | 'ways' | 'apps' | 'move' | 'words' | 'add' | 'review' | 'notes' | 'compare' | 'versions' | 'changes' | 'colours' | 'result';

export interface TourStep {
  name: StepName;
  title: string;
  text: string;
}

const forkful = `<a href="${FORKFUL}" target="_blank" rel="noreferrer">Forkful</a>`;

export const SHORT: TourStep[] = [
  { name: 'card', title: 'A card is one step', text: `Here, a customer pays for food. (The app is ${forkful}, a made-up example.)` },
  { name: 'roles', title: 'Who sees what', text: 'Each card says what every person should see after that step.' },
  { name: 'flow', title: 'Cards make a flow', text: 'Follow the arrows from START to END.' },
  { name: 'whole', title: 'The whole app on one map', text: 'Each box is one feature.' },
  { name: 'compare', title: 'Did something change?', text: 'Press <b>Compare</b>.' },
  { name: 'result', title: 'You see it at once', text: 'Green is new. Blue is changed. Red is gone.' },
];

export const FULL: TourStep[] = [
  { name: 'card', title: 'This is a card', text: `One card is one thing that a person does. Here, a hungry customer pays for dinner. (The app is ${forkful}, a made-up example.)` },
  { name: 'roles', title: 'Who sees what?', text: 'When the customer pays, the restaurant must see the new order. And <b>another</b> restaurant must see nothing at all! Every card says what each person should see.' },
  { name: 'flow', title: 'Cards in a row make a flow', text: 'Follow the arrows, like a treasure map. A flow begins at the green <b>START</b> and stops at the red <b>END</b>.' },
  { name: 'endings', title: 'Oh no, the card was refused!', text: 'Things don\'t always go well, so one flow can have several endings. Paying works: that is <b>v1.1</b>. The bank says no: that is <b>v1.2</b>. Same start, another end.' },
  { name: 'sections', title: 'Each big thing gets a section', text: 'Signing up, the menu, paying: each one is a <b>section</b>, which means one feature of the app. Click a name and you see only that part.' },
  { name: 'whole', title: 'The whole app at once', text: 'Woosh! Now you see all sections together. The lines show how one part leads to the next. (The button is <b>All sections</b>, at the top.)' },
  { name: 'ways', title: 'Down, or to the right?', text: 'Same flow, but now it reads from left to right. Try <b>Vertical</b> and <b>Horizontal</b>. In your own project, the AI asks you which one you like.' },
  { name: 'apps', title: 'A website and a phone app', text: 'The person who brings the food uses a phone app. It gets a map of its own: click <b>Courier App</b>.' },
  { name: 'move', title: 'Moving around', text: 'Drag the empty space to move the map. Scroll to zoom. <b>Double-click a card</b> and you fly right to it.' },
  { name: 'words', title: 'Your turn: change some words', text: 'Click in the marked box and write anything you like. The card on the map changes while you type. You can\'t break anything.' },
  { name: 'add', title: 'Need more cards?', text: '<b>Add</b> gives you a new step, a new flow or a whole new section. To join two cards, pull a line from the little dot on one card to the other card.' },
  { name: 'review', title: 'Yellow means: please check me', text: 'AI can draw these cards for you. When it is not sure, it makes the card yellow and asks. The AI draws, you are the boss. Press <b>Mark reviewed</b> and the yellow is gone.' },
  { name: 'notes', title: 'Notes, for rules and questions', text: 'Some things are not a step, like "every price must be exact". They live here, so that nobody forgets them.' },
  { name: 'compare', title: 'What is different?', text: 'Forkful had an idea: gift cards! Press <b>Compare</b> to see what that changes.' },
  { name: 'versions', title: 'Choose two versions', text: '<b>Before</b> is the old one, <b>After</b> is the new one.' },
  { name: 'changes', title: 'The list of changes', text: 'Click one and you fly to it.' },
  { name: 'colours', title: 'The colours tell the story', text: 'Tick <b>Show all sections</b> for the whole map. Green is new, blue is changed, red is gone. What stayed the same is grey.' },
];

export const STEPS_IN = { short: SHORT.length, full: FULL.length };
