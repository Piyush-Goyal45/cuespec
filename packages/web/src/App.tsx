import { useEffect, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { Boxes, Save, Plus, AlertTriangle, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react';
import type { NodeType } from '@cuespec/schema';
import { useGraphStore } from './store/graphStore';
import { Canvas } from './components/Canvas';
import { Inspector } from './components/Inspector';
import { NotesPanel } from './components/NotesPanel';
import { isPmNode } from './flow/types';
import { cn } from './utilities/cn';
import { DEMO } from './lib/api';

const APP_NAME = 'CueSpec Canvas';
const NODE_TYPES: NodeType[] = ['action', 'looper', 'workflow-start', 'workflow-end', 'reference', 'comment', 'precondition', 'credential'];

export function App() {
  const init = useGraphStore((s) => s.init);
  const manifest = useGraphStore((s) => s.manifest);
  const activeId = useGraphStore((s) => s.activeId);
  const title = useGraphStore((s) => s.title);
  const selectSection = useGraphStore((s) => s.selectSection);
  const activeCanvas = useGraphStore((s) => s.activeCanvas);
  const selectCanvas = useGraphStore((s) => s.selectCanvas);
  const viewMode = useGraphStore((s) => s.viewMode);
  const setViewMode = useGraphStore((s) => s.setViewMode);
  const dirty = useGraphStore((s) => s.dirty);
  const saving = useGraphStore((s) => s.saving);
  const error = useGraphStore((s) => s.error);
  const versionErrors = useGraphStore((s) => s.versionErrors);
  const save = useGraphStore((s) => s.save);
  const addNode = useGraphStore((s) => s.addNode);
  // real graph nodes = flow cards on canvas + parked notes; exclude the feature/section group boxes.
  const nodeCount = useGraphStore((s) => s.nodes.filter(isPmNode).length + s.notes.length);

  const [addType, setAddType] = useState<NodeType>('action');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);

  // Canvas grouping: the switcher lists manifest.canvases; the section rail shows only the active
  // canvas's sections. A manifest with no canvases falls back to a single implicit list.
  const canvases = manifest?.canvases ?? [];
  const sections = (manifest?.sections ?? []).filter((s) => !activeCanvas || s.canvas === activeCanvas);

  useEffect(() => {
    void init();
  }, [init]);

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 border-b border-border px-4 py-2">
        <Boxes size={18} />
        <h1 className="text-md font-semibold">{APP_NAME}</h1>
        <span className="text-sm text-muted-foreground">
          {manifest ? `${manifest.project} · ${title || '—'} · ${nodeCount} nodes` : 'loading…'}
        </span>

        <div className="ml-auto flex items-center gap-2">
          <div className="flex items-center border border-border">
            <button
              onClick={() => void setViewMode('single')}
              className={cn('px-2 py-1 text-xs', viewMode === 'single' ? 'bg-muted font-semibold' : 'hover:bg-muted')}
            >
              Section
            </button>
            <button
              onClick={() => void setViewMode('all')}
              className={cn('border-l border-border px-2 py-1 text-xs', viewMode === 'all' ? 'bg-muted font-semibold' : 'hover:bg-muted')}
            >
              All sections
            </button>
          </div>

          {viewMode === 'single' && (
            <>
              <select className="border border-border bg-white px-2 py-1 text-xs" value={addType} onChange={(e) => setAddType(e.target.value as NodeType)}>
                {NODE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button onClick={() => addNode(addType)} className="flex items-center gap-1 border border-border px-2 py-1 text-xs hover:bg-muted">
                <Plus size={14} /> Add
              </button>
              <button
                onClick={() => void save()}
                disabled={!dirty || saving}
                className={cn(
                  'flex items-center gap-1 border px-3 py-1 text-xs',
                  dirty && !saving ? 'border-border bg-primary text-primary-foreground hover:opacity-90' : 'border-border bg-muted text-muted-foreground cursor-not-allowed',
                )}
              >
                <Save size={14} /> {saving ? 'Saving…' : dirty ? 'Save *' : 'Saved'}{DEMO ? ' (this tab)' : ''}
              </button>
            </>
          )}
        </div>
      </header>

      {DEMO && (
        <div className="border-b border-border bg-primary px-4 py-1.5 text-xs text-primary-foreground">
          Playground: edit freely. Your changes stay in this browser tab only and are gone when you reload. Nothing
          is saved or sent anywhere.
        </div>
      )}

      {(error || versionErrors.length > 0) && (
        <div className="flex items-start gap-2 border-b border-border bg-muted px-4 py-2 text-xs text-muted-foreground">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <div>
            {error && <div>{error}</div>}
            {versionErrors.map((v) => (
              <div key={v}>{v}</div>
            ))}
          </div>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {leftCollapsed ? (
          <div className="flex w-9 shrink-0 flex-col items-center border-r border-border py-2">
            <button onClick={() => setLeftCollapsed(false)} title="Expand sections panel" className="p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
              <PanelLeftOpen size={16} />
            </button>
          </div>
        ) : (
          <nav className="flex w-56 shrink-0 flex-col border-r border-border">
            {canvases.length > 0 && (
              <div className="flex shrink-0 border-b border-border">
                {canvases.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => void selectCanvas(c.id)}
                    title={`${c.title} canvas`}
                    className={cn(
                      'flex-1 px-2 py-1.5 text-xs',
                      c.id === activeCanvas ? 'bg-muted font-semibold' : 'text-muted-foreground hover:bg-muted',
                    )}
                  >
                    {c.title}
                  </button>
                ))}
              </div>
            )}
            <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Sections</span>
              <button onClick={() => setLeftCollapsed(true)} title="Collapse panel" className="p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                <PanelLeftClose size={14} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {sections.map((section) => (
                <button
                  key={section.id}
                  onClick={() => void selectSection(section.id)}
                  className={cn('block w-full border-b border-border px-3 py-2 text-left hover:bg-muted', section.id === activeId && viewMode === 'single' && 'bg-muted')}
                >
                  <div className="text-sm font-medium">{section.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {section.nodeCount ?? '?'} nodes
                    {section.reviewCount ? <span className="ml-2 bg-amber-400 px-1 font-semibold text-black">{section.reviewCount} to review</span> : null}
                  </div>
                </button>
              ))}
              <NotesPanel />
            </div>
          </nav>
        )}

        <main className="min-w-0 flex-1">
          <ReactFlowProvider>
            <Canvas />
          </ReactFlowProvider>
        </main>

        {rightCollapsed ? (
          <div className="flex w-9 shrink-0 flex-col items-center border-l border-border py-2">
            <button onClick={() => setRightCollapsed(false)} title="Expand inspector panel" className="p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
              <PanelRightOpen size={16} />
            </button>
          </div>
        ) : (
          <aside className="flex w-80 shrink-0 flex-col border-l border-border">
            <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Inspector</span>
              <button onClick={() => setRightCollapsed(true)} title="Collapse panel" className="p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                <PanelRightClose size={14} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <Inspector />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
