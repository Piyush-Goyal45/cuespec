/**
 * COMPARE — what is different between two versions of the flows, card by card, in the words people see on the canvas.
 * Places on the map and the order in a file are not differences.
 */
import { LOOSE_SECTION } from '@cuespec/schema';
import type { Edge, Graph, GraphNode, Link } from '@cuespec/schema';
import { NODE_TYPE_META, nodeHeadline } from '../lib/nodeMeta';
import { joinId, sectionKey, shownEnd } from './edits';

/** One version of the flows (the server's answer has this shape too). */
export interface FlowVersion {
  sections: { canvas: string | null; id: string; title: string }[];
  graphs: Record<string, Graph>;
  sheets: Record<string, Record<string, string>>;
  links: Link[];
  problems: string[];
}

export type Status = 'new' | 'changed' | 'removed' | 'same';
export interface FieldChange {
  field: string;
  before: string;
  after: string;
}
export interface CardChange {
  /** Its name on the canvas, "<section>::<id>". */
  id: string;
  section: string;
  title: string;
  kind: string;
  status: Exclude<Status, 'same'>;
  /** What differs. For a new card everything it says (only `after`), for a removed one everything it said (only `before`). */
  fields: FieldChange[];
}
export interface SectionChange {
  id: string;
  title: string;
  status: Status;
  /** The old title, when it was renamed. */
  was?: string;
  cards: CardChange[];
  lines: number;
}
export interface Comparison {
  sections: SectionChange[];
  /** Status of every card and line on the map, by its name there. */
  cards: Record<string, Status>;
  lines: Record<string, Status>;
  counts: Record<Exclude<Status, 'same'>, number>;
  /** Both versions in one: the newer one, plus what is gone. */
  union: { graphs: Record<string, Graph>; links: Link[]; titles: Record<string, string> };
}

const NAMES: Record<string, string> = {
  action: 'What happens', workflowTitle: 'Workflow title', version: 'Version', text: 'Text', describes: 'Describes', key: 'Key', notes: 'Notes', status: 'Status', kind: 'Kind', negative: 'Negative test case',
  specRef: 'Tests', sheetRef: 'Data sheet', requires: 'Requires', produces: 'Produces', producesDefault: 'Produces by default', variantOf: 'Variant of', feature: 'Group', label: 'Label', flavor: 'Applies to', review: 'Needs review', hidden: 'Hidden', type: 'Kind of card',
};
const LEAVE_OUT = new Set(['id', 'position', 'expectedByRole', 'target']);

const words = (v: unknown): string => {
  if (v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && v.length === 0)) return '';
  if (v === true) return 'yes';
  if (Array.isArray(v)) return v.map(words).join(', ');
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
};

export function fieldChanges(a: GraphNode, b: GraphNode): FieldChange[] {
  const x = a as unknown as Record<string, unknown>;
  const y = b as unknown as Record<string, unknown>;
  const out: FieldChange[] = [];
  const add = (field: string, before: string, after: string) => {
    if (before !== after) out.push({ field, before, after });
  };
  if (a.type !== b.type) add(NAMES.type!, NODE_TYPE_META[a.type].label, NODE_TYPE_META[b.type].label);
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (k !== 'type' && !LEAVE_OUT.has(k)) add(NAMES[k] ?? k, words(x[k]), words(y[k]));
  const roles = [(x.expectedByRole ?? {}) as Record<string, string>, (y.expectedByRole ?? {}) as Record<string, string>] as const;
  for (const role of new Set([...Object.keys(roles[0]), ...Object.keys(roles[1])])) add(`${role} sees`, roles[0][role] ?? '', roles[1][role] ?? '');
  const to = (t: unknown) => (t ? `${(t as { section: string }).section} / ${(t as { nodeId: string }).nodeId}` : '');
  add('Points to', to(x.target), to(y.target));
  return out;
}

/** Everything one card says, first who sees what. Not its headline again: that stands above it. */
function allOf(n: GraphNode, side: 'before' | 'after'): FieldChange[] {
  const empty = { id: n.id, type: n.type } as GraphNode;
  return (side === 'after' ? fieldChanges(empty, n) : fieldChanges(n, empty)).filter((f) => f[side] !== nodeHeadline(n)).sort((a, b) => Number(b.field.endsWith(' sees')) - Number(a.field.endsWith(' sees')));
}

/** Rows of a data sheet by their id: each row is one test. */
function sheetChanges(name: string, before: string | undefined, after: string | undefined): FieldChange[] {
  if (before === undefined || after === undefined || before === after) return [];
  const rows = (text: string) => {
    const out = new Map<string, string>();
    for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/).slice(1).filter((l) => l.trim())) {
      const id = line.split(',')[0]!;
      out.set(id, out.has(id) ? `${out.get(id)}\n${line}` : line); // the baseline is several rows with one id
    }
    return out;
  };
  const [a, b] = [rows(before), rows(after)];
  return [...new Set([...a.keys(), ...b.keys()])].filter((id) => a.get(id) !== b.get(id)).map((id) => ({ field: `${name}, row "${id}"`, before: a.get(id) ?? '', after: b.get(id) ?? '' }));
}

const change = (section: string, n: GraphNode, status: CardChange['status'], fields: FieldChange[]): CardChange => ({ id: joinId(section, n.id), section, title: nodeHeadline(n), kind: NODE_TYPE_META[n.type].label, status, fields });

export function compare(from: FlowVersion, to: FlowVersion, canvas: string | null): Comparison {
  const on = (v: FlowVersion) => new Map(v.sections.filter((s) => s.canvas === canvas).map((s) => [s.id, s]));
  const [olds, news] = [on(from), on(to)];
  const out: Comparison = { sections: [], cards: {}, lines: {}, counts: { new: 0, changed: 0, removed: 0 }, union: { graphs: {}, links: [], titles: {} } };
  const where = (id: string) => (id === LOOSE_SECTION ? 'no section' : (news.get(id)?.title ?? olds.get(id)?.title ?? id));

  // A card that only went to another section is one change, not a new card and a lost one.
  const left = new Map<string, { section: string; node: GraphNode }>();
  for (const id of olds.keys()) {
    const now = new Set(to.graphs[sectionKey(canvas, id)]?.nodes.map((n) => n.id));
    for (const node of from.graphs[sectionKey(canvas, id)]?.nodes ?? []) if (!now.has(node.id)) left.set(`${node.type} ${node.id}`, { section: id, node });
  }
  const cameFrom = new Map<string, { section: string; node: GraphNode }>(); // by its new name
  const wentAway = new Set<string>(); // old names
  for (const id of news.keys()) {
    const had = new Set(from.graphs[sectionKey(canvas, id)]?.nodes.map((n) => n.id));
    for (const n of to.graphs[sectionKey(canvas, id)]?.nodes ?? []) {
      const old = had.has(n.id) ? undefined : left.get(`${n.type} ${n.id}`);
      if (!old) continue;
      left.delete(`${n.type} ${n.id}`);
      cameFrom.set(joinId(id, n.id), old);
      wentAway.add(joinId(old.section, n.id));
    }
  }

  for (const id of [...news.keys(), ...[...olds.keys()].filter((x) => !news.has(x))]) {
    const key = sectionKey(canvas, id);
    const [a, b] = [from.graphs[key], to.graphs[key]];
    const before = new Map((a?.nodes ?? []).map((n) => [n.id, n]));
    const cards: CardChange[] = [];
    for (const n of b?.nodes ?? []) {
      const old = before.get(n.id);
      const from1 = cameFrom.get(joinId(id, n.id));
      if (old || from1) {
        const base = old ?? from1!.node;
        const sheet = n.type === 'looper' && base.type === 'looper' && n.sheetRef === base.sheetRef ? sheetChanges(n.sheetRef.split('/').pop()!, from.sheets[sectionKey(canvas, from1?.section ?? id)]?.[n.sheetRef], to.sheets[key]?.[n.sheetRef]) : [];
        const fields = [...(from1 ? [{ field: 'Section', before: where(from1.section), after: where(id) }] : []), ...fieldChanges(base, n), ...sheet];
        if (fields.length) cards.push(change(id, n, 'changed', fields));
        out.cards[joinId(id, n.id)] = fields.length ? 'changed' : 'same';
      } else {
        cards.push(change(id, n, 'new', allOf(n, 'after')));
        out.cards[joinId(id, n.id)] = 'new';
      }
    }
    const after = new Set((b?.nodes ?? []).map((n) => n.id));
    const lost = (a?.nodes ?? []).filter((n) => !after.has(n.id) && !wentAway.has(joinId(id, n.id)));
    for (const n of lost) {
      cards.push(change(id, n, 'removed', allOf(n, 'before')));
      out.cards[joinId(id, n.id)] = 'removed';
    }

    const nodes = [...(b?.nodes ?? []), ...lost];
    const there = new Set(nodes.map((n) => n.id));
    const same = (e: Edge) => `${e.source} ${e.target}`;
    const was = new Map((a?.edges ?? []).map((e) => [same(e), e]));
    const is = new Set((b?.edges ?? []).map(same));
    let lines = 0;
    for (const e of b?.edges ?? []) {
      const old = was.get(same(e));
      const status: Status = !old ? 'new' : (old.label ?? '') !== (e.label ?? '') ? 'changed' : 'same';
      if (status !== 'same') lines += 1;
      out.lines[joinId(id, e.id)] = status;
    }
    const cut = (a?.edges ?? []).filter((e) => !is.has(same(e)) && there.has(e.source) && there.has(e.target)).map((e) => ({ ...e, id: `was-${e.id}` }));
    for (const e of cut) out.lines[joinId(id, e.id)] = 'removed';
    lines += cut.length;

    out.union.graphs[key] = { ...(b ?? a ?? { id, version: 1 }), id, title: where(id), nodes, edges: [...(b?.edges ?? []), ...cut] } as Graph;
    out.union.titles[id] = where(id);
    const [o, n] = [olds.get(id), news.get(id)];
    const status: Status = !o ? 'new' : !n ? 'removed' : o.title !== n.title || cards.length || lines ? 'changed' : 'same';
    out.sections.push({ id, title: where(id), status, ...(o && n && o.title !== n.title ? { was: o.title } : {}), cards, lines });
    for (const c of cards) out.counts[c.status] += 1;
  }

  const mine = (v: FlowVersion) => v.links.filter((l) => (l.canvas ?? null) === canvas);
  const same = (l: Link) => `${l.source} ${l.target}`;
  const [oldLinks, newLinks] = [new Map(mine(from).map((l) => [same(l), l])), new Map(mine(to).map((l) => [same(l), l]))];
  for (const [k, l] of newLinks) {
    const old = oldLinks.get(k);
    out.lines[`link::${l.id}`] = !old ? 'new' : (old.label ?? '') !== (l.label ?? '') ? 'changed' : 'same';
    out.union.links.push(l);
  }
  for (const [k, l] of oldLinks)
    if (!newLinks.has(k) && shownEnd(l.source) in out.cards && shownEnd(l.target) in out.cards) {
      out.union.links.push({ ...l, id: `was-${l.id}` });
      out.lines[`link::was-${l.id}`] = 'removed';
    }
  return out;
}

export const isDifferent = (c: Comparison) => c.sections.some((s) => s.status !== 'same') || Object.values(c.lines).some((s) => s !== 'same');

/** The two texts as pieces, so that only the words that differ stand out. */
export function wordDiff(before: string, after: string): { before: [string, boolean][]; after: [string, boolean][] } {
  const cut = (t: string) => t.split(/(\s+)/).filter(Boolean);
  const [a, b] = [cut(before), cut(after)];
  if (a.length * b.length > 250_000) return { before: [[before, true]], after: [[after, true]] };
  const len = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) len[i]![j] = a[i] === b[j] ? len[i + 1]![j + 1]! + 1 : Math.max(len[i + 1]![j]!, len[i]![j + 1]!);
  const x: [string, boolean][] = [];
  const y: [string, boolean][] = [];
  const put = (list: [string, boolean][], w: string, differs: boolean) => {
    const last = list.at(-1);
    if (last && last[1] === differs) last[0] += w;
    else list.push([w, differs]);
  };
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      put(x, a[i++]!, false);
      put(y, b[j++]!, false);
    } else if (j >= b.length || (i < a.length && len[i + 1]![j]! >= len[i]![j + 1]!)) put(x, a[i++]!, true);
    else put(y, b[j++]!, true);
  }
  return { before: x, after: y };
}
