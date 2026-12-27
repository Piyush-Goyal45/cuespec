/** One file with a whole set of flows: what "Download" writes and "Upload" reads. */
import { describeProblems, graphSchema, linksSchema, manifestSchema } from '@cuespec/schema';
import type { Graph, Link, Manifest } from '@cuespec/schema';
import { sectionKey } from '../store/edits';
import type { AllLayout } from './api';

export interface Flows {
  manifest: Manifest;
  /** By `sectionKey`. */
  graphs: Record<string, Graph>;
  links: Link[];
  /** Where people put cards and boxes. */
  places: AllLayout['positions'];
}

/** Without what is counted while reading. */
export const bare = (m: Manifest): Manifest => ({ ...m, sections: m.sections.map(({ nodeCount: _n, reviewCount: _r, problem: _p, ...s }) => s) });

export function writeFlows({ manifest, graphs, links, places }: Flows): { name: string; text: string } {
  const listed = manifest.sections.filter((s) => graphs[sectionKey(s.canvas ?? null, s.id)]);
  const m = bare({ ...manifest, sections: listed });
  const text = JSON.stringify({ cuespec: 'flows', format: 1, manifest: m, graphs: Object.fromEntries(listed.map((s) => sectionKey(s.canvas ?? null, s.id)).map((k) => [k, graphs[k]])), links, places }, null, 2);
  const base = m.project.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'my-flows';
  return { name: `${base}.cuespec.json`, text };
}

/** Throws an explanation in plain words. */
export function readFlows(text: string): Flows {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, '')) as Record<string, unknown>;
  } catch {
    throw new Error('it is damaged, or it is not a CueSpec file');
  }
  if (raw?.cuespec !== 'flows') throw new Error('it is not a CueSpec file. Choose one that was made with "Download"');
  if (typeof raw.format === 'number' && raw.format > 1) throw new Error('it was made by a newer CueSpec. Update CueSpec first');
  const m = manifestSchema.safeParse(raw.manifest);
  if (!m.success) throw new Error(describeProblems(m.error, raw.manifest));
  const cards = (raw.graphs ?? {}) as Record<string, unknown>;
  const graphs = Object.fromEntries(
    m.data.sections.map((s) => {
      const key = sectionKey(s.canvas ?? null, s.id);
      const g = graphSchema.safeParse(cards[key]);
      if (!g.success) throw new Error(`section "${s.title}": ${cards[key] ? describeProblems(g.error, cards[key]) : 'its cards are missing'}`);
      return [key, g.data as Graph];
    }),
  );
  const l = linksSchema.safeParse({ links: raw.links ?? [] });
  const places = Object.fromEntries(Object.entries((raw.places ?? {}) as AllLayout['positions']).filter(([, p]) => Number.isFinite(p?.x) && Number.isFinite(p?.y)));
  return { manifest: bare(m.data as Manifest), graphs, links: l.success ? (l.data.links as Link[]) : [], places };
}
