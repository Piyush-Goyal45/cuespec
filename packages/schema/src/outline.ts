import { z } from 'zod';
import { LOOSE_SECTION } from './links';
import type { Edge, Graph, GraphNode, Manifest } from './types';

/**
 * OUTLINE — an app's flows in the few words any AI chat can write without knowing CueSpec's files: sections, their flows,
 * the steps, and who sees what. `fromOutline` turns it into cards and lines. `outlinePrompt` is what a person pastes into
 * their AI to get one.
 */
const words = z.string().trim().min(1);
const states = z.union([words, z.array(words)]).optional();

const outlineStep = z.object({
  /** What the person does. */
  does: words,
  /** Role → what that person should see. */
  sees: z.record(z.string(), words).default({}),
  /** True when the app should say no. */
  refused: z.boolean().optional(),
  /** What the AI was not sure about. The card turns yellow until a person has answered. */
  question: z.string().optional(),
});
const outlineFlow = z.object({
  title: words,
  /** The way through the feature this flow belongs to ("By invitation"). Default: the flow's own title. */
  group: words.optional(),
  needs: states,
  leaves: states,
  steps: z.array(outlineStep).min(1),
  otherEndings: z.array(z.object({ insteadOfStep: z.number().int().min(1), leaves: states, steps: z.array(outlineStep).min(1) })).default([]),
});
export const outlineSchema = z.object({
  app: words,
  sections: z.array(z.object({ title: words, summary: z.string().optional(), /** "Website", "Phone app": each gets its own map. */ map: words.optional(), flows: z.array(outlineFlow).min(1) })).min(1),
});
export type Outline = z.input<typeof outlineSchema>;

/** Everything a set of flows consists of, without any files. */
export interface FlowSet {
  manifest: Manifest;
  /** By "<canvas>/<section>" ("/<section>" when there is only one map). */
  graphs: Record<string, Graph>;
}

const kebab = (text: string, otherwise: string): string =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '') || otherwise;

/** The same name twice gets a number. */
const namer = (taken = new Set<string>()) => (wanted: string): string => {
  let id = wanted;
  for (let i = 2; taken.has(id); i += 1) id = `${wanted}-${i}`;
  taken.add(id);
  return id;
};
const list = (s: string | string[] | undefined): string[] => (s === undefined ? [] : Array.isArray(s) ? s : [s]).map((x) => kebab(x, 'state'));

export function fromOutline(raw: unknown): FlowSet {
  const outline = outlineSchema.parse(raw);
  const maps = [...new Set(outline.sections.map((s) => s.map ?? outline.sections.find((x) => x.map)?.map).filter((m): m is string => Boolean(m)))];
  const canvasName = namer();
  const canvases = maps.length > 1 ? maps.map((title, i) => ({ id: canvasName(kebab(title, `map-${i + 1}`)), title })) : [];
  const canvasOf = (map: string | undefined) => canvases.find((c) => c.title === (map ?? maps[0]))?.id;

  const manifest: Manifest = { project: outline.app, version: 1, ...(canvases.length ? { canvases } : {}), sections: [] };
  const graphs: Record<string, Graph> = {};
  const sectionName = namer(new Set([LOOSE_SECTION]));

  outline.sections.forEach((section, at) => {
    const canvas = canvasOf(section.map);
    const id = sectionName(kebab(section.title, `section-${at + 1}`));
    const nodes: GraphNode[] = [];
    const edges: Edge[] = [];
    const cardName = namer();
    const join = (source: string, target: string) => edges.push({ id: `e${edges.length + 1}`, source, target, kind: 'flow' });
    const starts = new Map<string, number>();

    for (const flow of section.flows) {
      const title = flow.title.toUpperCase();
      const number = (starts.get(title) ?? 0) + 1; // the same flow from another starting point: 1, 2, 3
      starts.set(title, number);
      const feature = kebab(flow.group ?? flow.title, 'flow');
      const short = kebab(flow.title, 'flow');
      const branches = flow.otherEndings.length > 0;
      let endings = 0;
      const end = (from: string, leaves: string | string[] | undefined) => {
        endings += 1;
        const card = cardName(`${short}-end`);
        nodes.push({ id: card, type: 'workflow-end', workflowTitle: title, version: branches ? `${number}.${endings}` : `${number}`, feature, ...(leaves ? { produces: list(leaves) } : {}) });
        join(from, card);
      };
      const draw = (step: z.output<typeof outlineStep>, from: string, variantOf?: string): string => {
        const card = cardName(`${short}-step`);
        nodes.push({
          id: card,
          type: 'action',
          action: step.does,
          expectedByRole: Object.fromEntries(Object.entries(step.sees).map(([role, sees]) => [kebab(role, 'user'), sees])),
          status: 'draft',
          kind: variantOf === undefined ? 'golden' : 'variant',
          ...(variantOf ? { variantOf } : {}),
          ...(step.refused ? { negative: true } : {}),
          ...(step.question?.trim() ? { review: step.question.trim() } : {}),
          feature,
        });
        join(from, card);
        return card;
      };

      const start = cardName(`${short}-start`);
      nodes.push({ id: start, type: 'workflow-start', workflowTitle: title, version: `${number}`, feature, ...(flow.needs ? { requires: list(flow.needs) } : {}) });
      const main: string[] = [];
      for (const step of flow.steps) main.push(draw(step, main.at(-1) ?? start));
      end(main.at(-1)!, flow.leaves);
      for (const other of flow.otherEndings) {
        const instead = Math.min(other.insteadOfStep, main.length); // a number past the last step means: at the end
        let last = main[instead - 2] ?? start;
        for (const step of other.steps) last = draw(step, last, main[instead - 1]!);
        end(last, other.leaves);
      }
    }
    manifest.sections.push({ id, title: section.title, ...(canvas ? { canvas } : {}), graph: `${canvas ? `canvas/${canvas}/` : ''}sections/${id}/graph.json`, ...(section.summary ? { summary: section.summary } : {}) });
    graphs[`${canvas ?? ''}/${id}`] = { id, title: section.title, version: 1, nodes, edges };
  });
  return { manifest, graphs };
}

const EXAMPLE: Outline = {
  app: 'Lunchbox',
  sections: [
    {
      title: 'Ordering',
      flows: [
        {
          title: 'Place an order',
          needs: 'a signed-in customer',
          leaves: 'a placed order',
          steps: [
            { does: 'The customer puts two sandwiches in the cart.', sees: { customer: 'The cart shows 2 sandwiches and the total, $14.00.' } },
            {
              does: 'The customer pays by card.',
              sees: { customer: 'The page says "Order placed" with an order number.', shop: 'The new order appears in the order list.', 'other shop': 'Nothing. This order is not theirs.' },
              question: 'Does the customer also get an email?',
            },
          ],
          otherEndings: [{ insteadOfStep: 2, steps: [{ does: 'The bank refuses the card.', sees: { customer: 'A message says the card was refused. The cart is still full.', shop: 'No order appears.' }, refused: true }] }],
        },
      ],
    },
  ],
};

/** The text for the AI. `about` = the app in the person's own words, if they typed any. */
export function outlinePrompt(about = ''): string {
  return `I want a map of what my app must do, so that I can check it before anything is built or changed.

MY APP: ${about.trim() || '(I will describe it in my next message. Wait for that.)'}

If you can read my project's files, read the documents first and then the code. The code shows what the app does today, not
always what it should do. Where they differ, or where you have to guess, still write the step and put a "question" on it.

Answer with ONE JSON code block and nothing else, in exactly this shape:

\`\`\`json
${JSON.stringify(EXAMPLE, null, 2)}
\`\`\`

What the words mean
- "sections": one per feature, such as Signing up, Ordering, Payments. Put them in the order people meet them.
- "flows": one path through the feature, from start to end.
- "group" (optional): when a feature can be done in several ways, name the way. Signing up may have "Sign up directly", "By invitation" and "From the phone".
- "steps": what one person does, as one simple sentence. The normal path, where all goes well.
- "sees": what EVERY person who is affected should see after that step. Also name who should see nothing. Use the same name for a role everywhere.
- "otherEndings": what else can happen. "insteadOfStep" is the number of the normal step it replaces.
- "refused": true when the app should say no.
- "needs" and "leaves" (optional): the situation a flow starts from and the one it ends in. Use exactly the same words when one flow continues where another stopped.
- "question" (optional): something only I can answer. Never invent a rule silently.
- "map" (optional, on a section): "Website" or "Phone app", only if my app has both.

Rules
- Simple English that a child could follow. No code words, no addresses, no names of buttons you are not sure about.
- Begin with the 3 to 6 most important features and at most 5 flows each. We can add more later.`;
}
