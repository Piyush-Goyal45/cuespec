/**
 * WHAT IS MISSING, so that nobody has to look for it on the map:
 *   - workflows whose steps have no test yet (they are designed, but nothing runs)
 *   - straight lines where a test doesn't pass its result on, so the test below makes the same thing again
 * Pure code. The parallel runner says it with every full run, `validate` after every change to the map.
 */
const list = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const isCase = (n) => n.type === 'action' || n.type === 'looper';
/** Reach steps ("open the page") are driven inside the tests below them; they never have one of their own. */
const isReach = (n) => n.type === 'action' && !n.kind && !n.specRef;

/** The tested steps right above a node, and the starts it can come from. */
function above(graph, id) {
  const node = new Map(graph.nodes.map((n) => [n.id, n]));
  const into = new Map();
  for (const e of graph.edges) if ((e.kind ?? 'flow') === 'flow') into.set(e.target, [...(into.get(e.target) ?? []), e.source]);
  const steps = new Set();
  const starts = new Set();
  const seen = new Set();
  const go = (at) => {
    for (const src of into.get(at) ?? []) {
      const n = node.get(src);
      if (!n || seen.has(src)) continue;
      seen.add(src);
      if (n.type === 'workflow-start') starts.add(n);
      else if (isCase(n) && !isReach(n)) steps.add(n);
      else go(src);
    }
  };
  go(id);
  return { steps: [...steps], starts: [...starts] };
}

/**
 * @param graphs    [{ canvas, section, graph }]
 * @param isTested  (node) => does a test back this step?
 * @returns [{ canvas, section, flow, steps: [what happens], all: boolean }]  `all` = not one step of it has a test
 */
export function flowsWithoutTests(graphs, isTested) {
  const out = [];
  for (const { canvas, section, graph } of graphs) {
    const next = new Map();
    for (const e of graph.edges) if ((e.kind ?? 'flow') === 'flow') next.set(e.source, [...(next.get(e.source) ?? []), e.target]);
    const node = new Map(graph.nodes.map((n) => [n.id, n]));
    for (const start of graph.nodes.filter((n) => n.type === 'workflow-start')) {
      const inside = new Set();
      const todo = [start.id];
      while (todo.length) {
        const id = todo.pop();
        if (inside.has(id) || !node.has(id) || (id !== start.id && node.get(id).type === 'workflow-start')) continue;
        inside.add(id);
        if (node.get(id).type !== 'workflow-end') todo.push(...(next.get(id) ?? []));
      }
      const steps = [...inside].map((id) => node.get(id)).filter((n) => isCase(n) && !isReach(n));
      const missing = steps.filter((n) => !isTested(n));
      if (missing.length) out.push({ canvas, section, flow: `${start.workflowTitle} v${start.version}`, steps: missing.map((n) => n.action), all: missing.length === steps.length });
    }
  }
  return out;
}

/**
 * @param text  the source of every spec, golden, reacher and helper, joined
 * @returns [{ canvas, line, from }]  a line on which nothing is passed on. Empty when the suite has no relay at all.
 */
export function linesNotPassedOn(graphs, isTested, text) {
  const given = new Set([...text.matchAll(/\bpassOn\(\s*['"`]([^'"`]+)/g)].map((m) => m[1]));
  if (!given.size) return [];
  const out = new Map();
  const say = (canvas, line, from) => given.has(line) || out.set(`${canvas}|${line}`, { canvas, line, from });
  const byCanvas = Map.groupBy ? Map.groupBy(graphs, (g) => g.canvas) : graphs.reduce((m, g) => m.set(g.canvas, [...(m.get(g.canvas) ?? []), g]), new Map());
  for (const [canvas, gs] of byCanvas) {
    // states that somebody with a test starts from. A saved account passes its login on in its own way.
    const wanted = new Set();
    const saved = new Set(gs.flatMap(({ graph }) => graph.nodes.filter((n) => n.type === 'credential').flatMap((n) => n.requires ?? [])));
    for (const { graph } of gs)
      for (const n of graph.nodes)
        if (isCase(n) && isTested(n)) {
          const { steps, starts } = above(graph, n.id);
          for (const s of starts) for (const h of s.requires ?? []) wanted.add(h);
          for (const s of steps) if (isTested(s) && !list(s.specRef).some((id) => list(n.specRef).includes(id)) && steps.length === 1) say(canvas, s.id, s.action);
        }
    for (const { graph } of gs)
      for (const n of graph.nodes)
        if (n.type === 'workflow-end')
          for (const h of n.produces ?? []) if (wanted.has(h) && !saved.has(h) && above(graph, n.id).steps.some(isTested)) say(canvas, h, `${n.workflowTitle} v${n.version}`);
  }
  return [...out.values()];
}
