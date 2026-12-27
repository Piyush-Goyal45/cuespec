import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Background, ConnectionMode, Controls, MiniMap, ReactFlow, ReactFlowProvider, getViewportForBounds, useReactFlow } from '@xyflow/react';
import { ArrowLeftRight, ChevronRight, History, Minus, Plus, Undo2 } from 'lucide-react';
import { LOOSE_SECTION } from '@cuespec/schema';
import { DIFF_MARK, FlowNode } from '../flow/FlowNode';
import { GroupNode } from '../flow/GroupNode';
import { FlowEdge } from '../flow/OrthogonalEdge';
import { wordDiff } from '../store/compare';
import type { Comparison, FieldChange, SectionChange, Status } from '../store/compare';
import { canvasKey, changeOf, useCompareStore, versionName } from '../store/compareStore';
import { hasUnsaved, useGraphStore } from '../store/graphStore';
import { isBox, sizeOf } from '../store/view';
import { useTheme } from '../store/theme';
import { flyTo, flyToBox, theMap } from './flyTo';
import { cn } from '../utilities/cn';
import { HOSTED } from '../lib/api';
import { useSpaces } from '../store/spaces';
import type { PmNode } from '../flow/types';

const nodeTypes = { pm: FlowNode, pmGroup: GroupNode };
const edgeTypes = { pm: FlowEdge };

function VersionPicker({ side, label }: { side: 'from' | 'to'; label: string }) {
  const value = useCompareStore((s) => s[side]);
  const versions = useCompareStore((s) => s.versions);
  const { choose } = useCompareStore.getState();
  return (
    <label className="flex min-w-0 cursor-pointer items-center border border-field-border bg-surface text-xs hover:border-muted-foreground focus-within:border-field-border-strong">
      <span className="pl-2 text-[11px] text-muted-foreground">{label}</span>
      <select aria-label={label} className="w-60 min-w-0 cursor-pointer bg-transparent px-1.5 py-1 text-xs outline-none" value={value} onChange={(e) => void choose(side, e.target.value)}>
        <option value="now">{versionName('now', versions)}</option>
        {!HOSTED && <option value="saved">{versionName('saved', versions)}</option>}
        {versions?.original && <option value="kept:original">{versionName('kept:original', versions)}</option>}
        {versions?.named?.map((v) => (
          <option key={v.id} value={`kept:${v.id}`}>
            {versionName(`kept:${v.id}`, versions)}
          </option>
        ))}
        {versions?.git && (
          <>
            {versions.commits.length > 0 && <option value="git:HEAD">{versionName('git:HEAD', versions)}</option>}
            <optgroup label="Branches">
              {versions.branches.map((b) => (
                <option key={b} value={`git:${b}`}>
                  {b}
                </option>
              ))}
            </optgroup>
            <optgroup label="Commits that changed the flows">
              {versions.commits.map((c) => (
                <option key={c.ref} value={`git:${c.ref}`}>
                  {c.date} {c.subject.slice(0, 70)}
                </option>
              ))}
            </optgroup>
          </>
        )}
      </select>
    </label>
  );
}

const Tag = ({ status }: { status: Exclude<Status, 'same'> }) => (
  <span className="shrink-0 px-1 text-[10px] font-bold uppercase text-on-mark" style={{ backgroundColor: DIFF_MARK[status].colour }}>
    {DIFF_MARK[status].word}
  </span>
);

const sum = (r: Comparison | undefined) => (r ? r.counts.new + r.counts.changed + r.counts.removed : 0);

/** How many of each, small, on a section's row. */
const Counts = ({ cards }: { cards: { status: Exclude<Status, 'same'> }[] }) => (
  <span className="ml-auto flex shrink-0 gap-1">
    {(['new', 'changed', 'removed'] as const).map((k) => {
      const n = cards.filter((c) => c.status === k).length;
      return n ? (
        <span key={k} title={`${n} ${k}`} className="min-w-5 px-1 text-center text-[11px] font-semibold text-on-mark" style={{ backgroundColor: DIFF_MARK[k].colour }}>
          {n}
        </span>
      ) : null;
    })}
  </span>
);

function SectionRow({ section, open, together }: { section: SectionChange; open: boolean; together: boolean }) {
  const selectedId = useCompareStore((s) => s.selectedId);
  const whole = useCompareStore((s) => s.shown === 'map');
  const { select, show } = useCompareStore.getState();
  const title = section.id === LOOSE_SECTION ? 'In no section' : section.title;
  return (
    <section aria-label={title} className="group border-b border-border">
      <div className={cn('flex items-center', open && 'bg-muted')}>
        <button onClick={(e) => void show(section.id, e.ctrlKey || e.metaKey)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-2 text-left text-sm font-medium hover:bg-muted">
          <ChevronRight size={14} className={cn('shrink-0 text-muted-foreground transition-transform duration-150', open && 'rotate-90')} />
          <span className="truncate">{title}</span>
          {(section.status === 'new' || section.status === 'removed') && <Tag status={section.status} />}
          <Counts cards={section.cards} />
        </button>
        {!whole && <button
          onClick={() => void show(section.id, true)}
          title={open ? 'Take it off the map' : 'Show it together with what is on the map (or Ctrl+click its name)'}
          aria-label={open ? `Take ${title} off the map` : `Also show ${title}`}
          className={cn('mr-1.5 shrink-0 p-1 text-muted-foreground hover:text-foreground focus:opacity-100', open && !together ? 'invisible' : 'opacity-0 group-hover:opacity-100')}
        >
          {open ? <Minus size={13} /> : <Plus size={13} />}
        </button>}
      </div>
      {open && (
        <div className="pb-1.5">
          {section.was && <div className="px-3 text-xs text-muted-foreground">was called &quot;{section.was}&quot;</div>}
          {section.cards.map((c) => (
            <button key={c.id} onClick={() => void select(c.id, true)} aria-pressed={c.id === selectedId} className={cn('flex w-full items-start gap-1.5 px-3 py-1 text-left text-xs hover:bg-muted', c.id === selectedId && 'bg-picked')}>
              <Tag status={c.status} />
              <span className="min-w-0">
                <span className="line-clamp-2">{c.title}</span>
                <span className="text-[11px] text-muted-foreground">
                  {c.kind}
                  {c.fields.length > 0 && `: ${c.fields.length === 1 ? c.fields[0]!.field : `${c.fields.length} differences`}`}
                </span>
              </span>
            </button>
          ))}
          {section.lines > 0 && (
            <div className="px-3 py-1 text-[11px] text-muted-foreground">
              {section.lines} {section.lines === 1 ? 'line' : 'lines'} different
            </div>
          )}
          {section.status === 'same' && <div className="px-3 py-1 text-xs text-muted-foreground">Nothing is different here.</div>}
        </div>
      )}
    </section>
  );
}

/** Click a section: its changes open, and the map shows only that section. */
function ChangeList({ result }: { result: Comparison | undefined }) {
  const shown = useCompareStore((s) => s.shown);
  const opened = useCompareStore((s) => s.opened);
  const [rest, setRest] = useState(false);
  if (!result) return null;
  const changed = result.sections.filter((s) => s.status !== 'same');
  const same = result.sections.filter((s) => s.status === 'same');
  const whole = shown === 'map';
  const together = !whole && shown.length > 1;
  const isOpen = (s: SectionChange) => (whole ? s.id === opened : shown.includes(s.id));
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {changed.map((s) => (
        <SectionRow key={s.id} section={s} open={isOpen(s)} together={together} />
      ))}
      {same.length > 0 && (
        <>
          <button onClick={() => setRest(!rest)} aria-expanded={rest} className="flex w-full items-center gap-1.5 px-2 py-2 text-left text-xs text-muted-foreground hover:bg-muted">
            <ChevronRight size={13} className={cn('transition-transform duration-150', rest && 'rotate-90')} /> {same.length} {same.length === 1 ? 'section' : 'sections'} without changes
          </button>
          {rest && same.map((s) => <SectionRow key={s.id} section={s} open={isOpen(s)} together={together} />)}
        </>
      )}
    </div>
  );
}

const Side = ({ title, parts, colour, gone }: { title: string; parts: [string, boolean][]; colour: string; gone?: boolean }) => (
  <div className="border border-border p-1.5">
    <div className="text-[10px] font-semibold uppercase text-muted-foreground">{title}</div>
    <div className="whitespace-pre-wrap break-words text-xs">
      {parts.length === 0 ? <span className="text-muted-foreground">(empty)</span> : parts.map(([text, differs], i) => (differs ? <mark key={i} className={cn('text-foreground', gone && 'line-through')} style={{ backgroundColor: colour }}>{text}</mark> : <span key={i}>{text}</span>))}
    </div>
  </div>
);

function Field({ change }: { change: FieldChange }) {
  const { before, after } = useMemo(() => wordDiff(change.before, change.after), [change]);
  return (
    <div className="space-y-1">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{change.field}</div>
      <Side title="Before" parts={before} colour="var(--text-before)" gone />
      <Side title="After" parts={after} colour="var(--text-after)" />
    </div>
  );
}

function Details({ result }: { result: Comparison | undefined }) {
  const selectedId = useCompareStore((s) => s.selectedId);
  const change = changeOf(result, selectedId);
  if (!selectedId) return <p className="p-4 text-sm text-muted-foreground">Click a card, or a change in the list, to see what is different.</p>;
  if (!change) return <p className="p-4 text-sm text-muted-foreground">This card is the same in both versions.</p>;
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center gap-2">
        <Tag status={change.status} />
        <span className="text-xs text-muted-foreground">{change.kind}</span>
      </div>
      <p className="text-sm">{change.title}</p>
      {change.status === 'new' && <p className="text-xs text-muted-foreground">This card is only in "After".</p>}
      {change.status === 'removed' && <p className="text-xs text-muted-foreground">This card is only in "Before".</p>}
      {change.fields.map((f) => (
        <Field key={f.field} change={f} />
      ))}
    </div>
  );
}

function Map() {
  const nodes = useCompareStore((s) => s.nodes);
  const edges = useCompareStore((s) => s.edges);
  const focusId = useCompareStore((s) => s.focusId);
  const theme = useTheme((s) => s.theme);
  const { select, measured } = useCompareStore.getState();
  const flow = useReactFlow();
  useEffect(() => {
    const editing = theMap.flow;
    theMap.flow = flow;
    return () => void (theMap.flow = editing);
  }, [flow]);
  const frame = useRef<HTMLDivElement>(null);
  // Another section: it is in the middle from its first moment on the screen. No jump, nothing sliding in from somewhere.
  const what = nodes.map((n) => n.id).join();
  useLayoutEffect(() => {
    const roots = nodes.filter((n) => !n.parentId).map((n) => ({ ...n.position, ...sizeOf(n) }));
    const box = frame.current?.getBoundingClientRect();
    if (!roots.length || !box?.width) return;
    const [x, y] = [Math.min(...roots.map((r) => r.x)), Math.min(...roots.map((r) => r.y))];
    const bounds = { x, y, width: Math.max(...roots.map((r) => r.x + r.width)) - x, height: Math.max(...roots.map((r) => r.y + r.height)) - y };
    void flow.setViewport(getViewportForBounds(bounds, box.width, box.height, 0.05, 1.1, 0.08));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [what, flow]);
  useEffect(() => {
    if (!focusId) return;
    useCompareStore.setState({ focusId: null });
    (isBox(focusId) ? flyToBox : flyTo)(flow, useCompareStore.getState().nodes, focusId);
  }, [focusId, flow]);
  return (
    <div ref={frame} className="h-full w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        // every dot on a card is of one kind (see FlowNode), so lines are only found in loose mode
        connectionMode={ConnectionMode.Loose}
        nodesDraggable={false}
        nodesConnectable={false}
        deleteKeyCode={null}
        onNodeClick={(_e, n) => n.type === 'pm' && void select(n.id, true)}
        onPaneClick={() => void select(null)}
        onNodesChange={(changes) => {
          // only the measured sizes: they are needed to draw the lines
          const sizes = new globalThis.Map(changes.flatMap((c) => (c.type === 'dimensions' && c.dimensions ? [[c.id, c.dimensions] as const] : [])));
          if (sizes.size) measured(sizes);
        }}
        minZoom={0.05}
        colorMode={theme}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="var(--map-dots)" gap={20} />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          nodeColor={(n) => {
            const diff = (n.data as PmNode['data']).diff;
            return diff && diff !== 'same' ? DIFF_MARK[diff].colour : 'var(--map-overview)';
          }}
        />
      </ReactFlow>
    </div>
  );
}

export function CompareView() {
  const canvases = useGraphStore((s) => s.content?.manifest.canvases) ?? [];
  const unsaved = useGraphStore(hasUnsaved);
  const { canvas, results, loading, error, problems, from, to, versions, shown } = useCompareStore();
  const { close, swap, setCanvas, showAll } = useCompareStore.getState();
  const result = results[canvasKey(canvas)];
  const total = Object.values(results).reduce((n, r) => n + sum(r), 0);
  const nothing = !loading && !error && result && !result.sections.some((s) => s.status !== 'same');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-bar px-4 py-2">
        <span className="text-xs font-semibold">Compare</span>
        <VersionPicker side="from" label="Before" />
        <button onClick={() => void swap()} title="Swap the two" aria-label="Swap the two versions" className="border border-border bg-surface p-1.5 hover:bg-muted">
          <ArrowLeftRight size={13} />
        </button>
        <VersionPicker side="to" label="After" />
        {result && !loading && (
          <span role="status" className="flex items-center gap-2 text-xs">
            {(['new', 'changed', 'removed'] as const).map((k) => (
              <span key={k} className={cn('flex items-center gap-1', !result.counts[k] && 'text-muted-foreground')}>
                <span className="h-2.5 w-2.5" style={{ backgroundColor: DIFF_MARK[k].colour }} />
                {result.counts[k]} {k}
              </span>
            ))}
          </span>
        )}
        <label title="The whole map: what is the same is dimmed, the changes stand out" className="flex cursor-pointer items-center gap-1.5 border-l border-border pl-3 text-xs">
          <input type="checkbox" checked={shown === 'map'} onChange={(e) => void showAll(e.target.checked)} className="h-3.5 w-3.5 cursor-pointer accent-check" />
          Show all sections
        </label>
        {HOSTED && (
          <button onClick={() => useSpaces.getState().ask('version')} title="Like a photo of your map, to compare with later" className="flex items-center gap-1.5 border border-border bg-surface px-2 py-1 text-xs hover:bg-muted">
            <History size={13} /> Keep this version
          </button>
        )}
        <button onClick={close} className="ml-auto flex items-center gap-1.5 border border-border bg-surface px-2 py-1 text-xs hover:bg-muted">
          <Undo2 size={14} /> Back to editing
        </button>
      </div>
      {(error || problems.length > 0) && (
        <div role="alert" className="border-b border-border bg-warn px-4 py-1.5 text-xs">
          {error ?? problems.join('. ')}
        </div>
      )}
      {versions && !versions.git && !HOSTED && <div className="border-b border-border bg-muted px-4 py-1.5 text-xs text-muted-foreground">These flows are not in a Git repository, so there are no branches or commits to choose from.</div>}
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Changes" data-tour="changes" className="flex w-72 shrink-0 flex-col border-r border-border">
          {canvases.length > 1 && (
            <div className="flex shrink-0 border-b border-border">
              {canvases.map((c) => (
                <button key={c.id} onClick={() => void setCanvas(c.id)} className={cn('flex-1 px-2 py-1.5 text-xs', c.id === canvas ? 'bg-muted font-semibold' : 'text-muted-foreground hover:bg-muted')}>
                  {c.title} ({sum(results[c.id])})
                </button>
              ))}
            </div>
          )}
          <ChangeList result={result} />
        </nav>
        <main data-tour="map2" className="relative min-w-0 flex-1">
          <ReactFlowProvider>
            <Map />
          </ReactFlowProvider>
          {(loading || nothing) && (
            <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center">
              <span className="border border-border bg-surface px-3 py-2 text-xs text-muted-foreground">
                {loading ? 'Comparing…' : total ? 'No differences on this canvas. See the other one.' : from === to ? (HOSTED && !versions?.original && !versions?.named?.length ? 'There is no earlier version yet. Press "Keep this version" now, change something, and come back here.' : 'This is twice the same version. Choose another one.') : !HOSTED && from !== 'now' && to !== 'now' && unsaved ? 'No differences. Your unsaved edits count only in "Now".' : 'No differences between these two versions.'}
              </span>
            </div>
          )}
        </main>
        <aside className="w-80 shrink-0 overflow-y-auto border-l border-border">
          <Details result={result} />
        </aside>
      </div>
    </div>
  );
}
