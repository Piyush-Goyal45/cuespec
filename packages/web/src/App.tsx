import { useEffect, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { AlertTriangle, ArrowRight, GitCompare, Moon, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Plus, Redo2, RotateCcw, Save, Sun, Undo2, X } from 'lucide-react';
import { LOOSE_SECTION } from '@cuespec/schema';
import { hasUnsaved, useGraphStore } from './store/graphStore';
import { isDirty, isNote, sectionKey } from './store/edits';
import { sectionsOn } from './store/view';
import { switchTheme, useTheme } from './store/theme';
import { AddMenu } from './components/AddMenu';
import { Canvas } from './components/Canvas';
import { HelpBox } from './components/HelpBox';
import { Inspector } from './components/Inspector';
import { CompareView } from './components/CompareView';
import { useCompareStore } from './store/compareStore';
import { cn } from './utilities/cn';
import { FORKFUL, HOSTED } from './lib/api';
import { useSpaces } from './store/spaces';
import { Dialogs } from './components/Dialogs';
import { HelpMenu, MoreMenu, WatchTests } from './components/Menu';
import { LiveBar } from './live/LiveLayer';
import { simulate } from './live/simulate';

const APP_NAME = 'CueSpec Canvas';

/** The tutorial is a separate piece of code: only those who start it load it. */
const startTour = (which: 'short' | 'full') =>
  import('./components/tour').then(
    (t) => t.startTour(which),
    () => useGraphStore.setState({ error: 'The tutorial could not be loaded. Check your connection and try again.' }),
  );

const inField = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export function App() {
  const content = useGraphStore((s) => s.content);
  const activeId = useGraphStore((s) => s.activeId);
  const activeCanvas = useGraphStore((s) => s.activeCanvas);
  const viewMode = useGraphStore((s) => s.viewMode);
  const unsaved = useGraphStore(hasUnsaved);
  const saving = useGraphStore((s) => s.saving);
  const error = useGraphStore((s) => s.error);
  const notice = useGraphStore((s) => s.notice);
  const conflict = useGraphStore((s) => s.conflict);
  const versionErrors = useGraphStore((s) => s.versionErrors);
  const canUndo = useGraphStore((s) => s.past.length > 0);
  const canRedo = useGraphStore((s) => s.future.length > 0);
  const { init, selectSection, selectCanvas, setViewMode, save, takeTheirs, undo, redo, add, dismissNotice } = useGraphStore.getState();

  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [help, setHelp] = useState(false);
  const comparing = useCompareStore((s) => s.open);
  const { current, kept, edited, changed } = useSpaces();
  const { ask, open: openSet, startOver } = useSpaces.getState();
  const theme = useTheme((s) => s.theme);

  // Canvas grouping: the switcher lists manifest.canvases; the section rail shows only the active
  // canvas's sections. A manifest with no canvases falls back to a single implicit list.
  const canvases = content?.manifest.canvases ?? [];
  const sections = content ? sectionsOn(content.manifest, activeCanvas).filter((s) => s.id !== LOOSE_SECTION) : [];
  const title = viewMode === 'all' ? 'All sections' : sections.find((s) => s.id === activeId)?.title;

  const begun = useRef(false);
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    if (!HOSTED) return void init();
    void useSpaces
      .getState()
      .begin()
      .then((firstVisit) => {
        // the docs and people's own canvases link to these; the address is tidied, so that a reload doesn't do it again
        const wish = window.location.hash;
        if (wish) window.history.replaceState(null, '', window.location.pathname);
        if (wish === '#get') ask('get');
        else if (window.innerWidth < 760) return firstVisit || wish ? ask('small') : undefined;
        else if (wish === '#full-tutorial') void startTour('full');
        else if (wish === '#watch-tests' && useSpaces.getState().current === 'example') void simulate('passed');
        else if (firstVisit || wish === '#tutorial') void startTour('short');
      })
      .catch((e: unknown) => useGraphStore.setState({ error: e instanceof Error ? e.message : String(e) }));
  }, [init]);

  // Edits survive switching sections and views; only leaving the page loses them, so only that asks. Hosted, they are saved
  // a moment after each change; then it asks only in that moment, or when this browser can't keep anything.
  const atRisk = (unsaved && current !== 'tour') || (HOSTED && !kept && edited && current !== 'tour');
  useEffect(() => {
    if (!atRisk) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [atRisk]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || useCompareStore.getState().open) return; // comparing only looks
      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        void save();
      } else if (inField(e.target)) return; // a text field has its own undo
      else if (key === 'z') {
        e.preventDefault();
        void (e.shiftKey ? redo() : undo());
      } else if (key === 'y') {
        e.preventDefault();
        void redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, undo, redo]);

  const tool = 'border border-border p-1.5 hover:bg-muted disabled:cursor-not-allowed disabled:text-faint disabled:hover:bg-background';
  const answer = 'border border-amber-600 bg-surface px-2 py-1 font-medium hover:bg-warn-hover';

  return (
    <ReactFlowProvider>
      <div data-tour="app" className="flex h-full flex-col">
        <header className="flex items-center gap-2 border-b border-border px-4 py-2">
          <img src={`${import.meta.env.BASE_URL}icon.png`} alt="" width={24} height={24} />
          <h1 className="text-md font-semibold">{APP_NAME}</h1>
          <span className="truncate text-sm text-muted-foreground">{!content ? 'loading…' : comparing ? content.manifest.project : `${content.manifest.project} · ${title ?? '—'}`}</span>

          <div className={cn('ml-auto flex shrink-0 items-center gap-2', comparing && 'hidden')}>
            {HOSTED && current === 'example' && <WatchTests />}
            <button data-tour="compare" onClick={() => void useCompareStore.getState().start()} title="See what is different between two versions" className="flex items-center gap-1 border border-border px-2 py-1 text-xs hover:bg-muted">
              <GitCompare size={14} /> Compare
            </button>
            <div data-tour="views" className="flex items-center border border-border">
              <button onClick={() => void setViewMode('single')} className={cn('px-2 py-1 text-xs', viewMode === 'single' ? 'bg-muted font-semibold' : 'hover:bg-muted')}>
                Section
              </button>
              <button onClick={() => void setViewMode('all')} className={cn('border-l border-border px-2 py-1 text-xs', viewMode === 'all' ? 'bg-muted font-semibold' : 'hover:bg-muted')}>
                All sections
              </button>
            </div>
            <div data-tour="undo" className="flex items-center gap-2">
              <button onClick={() => void undo()} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo" className={tool}>
                <Undo2 size={14} />
              </button>
              <button onClick={() => void redo()} disabled={!canRedo} title="Redo (Ctrl+Y)" aria-label="Redo" className={tool}>
                <Redo2 size={14} />
              </button>
            </div>
            <div data-tour="add">
              <AddMenu />
            </div>
            {!HOSTED && (
              <button
                onClick={() => void save()}
                disabled={!unsaved || saving}
                title={unsaved ? 'Save everything unsaved (Ctrl+S)' : 'Nothing to save'}
                className={cn(
                  'flex items-center gap-1 border px-3 py-1 text-xs',
                  unsaved && !saving ? 'border-border bg-primary text-primary-foreground hover:opacity-90' : 'cursor-not-allowed border-border bg-muted text-muted-foreground',
    
            )}
              >
                <Save size={14} /> {saving ? 'Saving…' : unsaved ? 'Save *' : 'Saved'}
              </button>
            )}
          </div>
          <button onClick={switchTheme} title={theme === 'dark' ? 'Light mode' : 'Dark mode'} aria-label={theme === 'dark' ? 'Light mode' : 'Dark mode'} className={cn(tool, comparing && 'ml-auto')}>
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          <HelpMenu onTour={(which) => void startTour(which)} onTips={() => setHelp(true)} />
          <MoreMenu />
        </header>

        {HOSTED && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-muted px-4 py-1.5 text-xs">
            {current === 'upload' ? (
              <span className="mr-auto">
                You opened <b>{content?.manifest.project ?? 'a file'}</b>. It stays in this browser.{' '}
                <button onClick={() => void openSet('example')} className="underline">
                  Back to the example
                </button>
              </span>
            ) : (
              <span className="mr-auto">
                This is an example: <b>Forkful</b>, a food delivery app.{' '}
                <a href={FORKFUL} target="_blank" rel="noreferrer" className="underline">
                  See the app
                </a>
                <span className="ml-3 text-muted-foreground">CueSpec isn&apos;t in the cloud yet: to work with your AI agent, run it on your computer.</span>
              </span>
            )}
            {current === 'example' && changed && (
              <button onClick={() => void startOver()} title="Put the example back as it was" className="flex items-center gap-1 border border-field-border bg-surface px-2.5 py-1 text-xs hover:bg-background">
                <RotateCcw size={12} /> Start over
              </button>
            )}
            <button onClick={() => ask('get')} className="flex items-center gap-1 bg-primary px-2.5 py-1 text-xs text-primary-foreground hover:opacity-90">
              Use it on my own app <ArrowRight size={13} />
            </button>
          </div>
        )}

        {!comparing && <LiveBar />}

        {comparing && <CompareView />}

        {!comparing && conflict && (
          <div role="alert" className="flex flex-wrap items-center gap-2 border-b border-amber-500 bg-warn px-4 py-2 text-xs">
            <AlertTriangle size={14} className="shrink-0 text-warn-text" />
            <span className="mr-auto">{conflict.message}.</span>
            <button onClick={() => void takeTheirs()} className={answer}>
              Show the new version (drops my edits)
            </button>
            <button onClick={() => void save(true)} className={answer}>
              Save mine over it
            </button>
          </div>
        )}

        {!comparing && notice && (
          <div role="status" className="flex items-center gap-2 border-b border-border bg-info px-4 py-1.5 text-xs">
            <span className="mr-auto">{notice}</span>
            <button onClick={dismissNotice} aria-label="Close this remark" className="p-0.5 text-muted-foreground hover:text-foreground">
              <X size={13} />
            </button>
          </div>
        )}

        {!comparing && (error || versionErrors.length > 0) && (
          <div role="alert" className="flex items-start gap-2 border-b border-border bg-muted px-4 py-2 text-xs text-muted-foreground">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <div>
              {error && <div>{error}</div>}
              {versionErrors.map((v) => (
                <div key={v}>{v}</div>
              ))}
            </div>
          </div>
        )}

        {/* kept, only out of sight, so that editing goes on exactly where it was */}
        <div data-tour="work" className={cn('flex min-h-0 flex-1', comparing && 'hidden')}>
          {leftCollapsed ? (
            <div className="flex w-9 shrink-0 flex-col items-center border-r border-border py-2">
              <button onClick={() => setLeftCollapsed(false)} title="Expand sections panel" className="p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                <PanelLeftOpen size={16} />
              </button>
            </div>
          ) : (
            <nav className="flex w-56 shrink-0 flex-col border-r border-border">
              {canvases.length > 0 && (
                <div data-tour="maps" className="flex shrink-0 border-b border-border">
                  {canvases.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => void selectCanvas(c.id)}
                      title={`${c.title} canvas`}
                      className={cn('flex-1 px-2 py-1.5 text-xs', c.id === activeCanvas ? 'bg-muted font-semibold' : 'text-muted-foreground hover:bg-muted')}
                    >
                      {c.title}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex shrink-0 items-center border-b border-border px-3 py-1.5">
                <span className="mr-auto text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Sections</span>
                <button onClick={() => void add('section', { x: 0, y: 0 })} title="Add a section" aria-label="Add a section" className="p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                  <Plus size={14} />
                </button>
                <button onClick={() => setLeftCollapsed(true)} title="Collapse panel" className="p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                  <PanelLeftClose size={14} />
                </button>
              </div>
              <div data-tour="sections" className="min-h-0 overflow-y-auto">
                {sections.map((section) => {
                  const doc = content?.docs[sectionKey(activeCanvas, section.id)];
                  const count = doc?.graph.nodes.filter((n) => !isNote(n)).length ?? section.nodeCount ?? 0;
                  const review = doc ? doc.graph.nodes.filter((n) => n.review).length : (section.reviewCount ?? 0);
                  return (
                    <button
                      key={section.id}
                      onClick={() => void selectSection(section.id)}
                      className={cn('block w-full border-b border-border px-3 py-2 text-left hover:bg-muted', section.id === activeId && viewMode === 'single' && 'bg-muted')}
                    >
                      <div className="text-sm font-medium">{section.title}</div>
                      {section.problem && <div className="text-xs text-danger-text">Can&apos;t be shown: {section.problem}</div>}
                      <div className="text-xs text-muted-foreground">
                        {section.problem ? null : `${count} ${count === 1 ? 'card' : 'cards'}`}
                        {doc && isDirty(doc) ? <span className="ml-2 font-semibold text-foreground">unsaved</span> : null}
                        {review ? <span className="ml-2 bg-amber-400 px-1 font-semibold text-black">{review} to review</span> : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </nav>
          )}

          <main data-tour="map" className="relative min-w-0 flex-1">
            <Canvas />
            {help && <HelpBox onClose={() => setHelp(false)} />}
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
      {HOSTED && <Dialogs onTour={(which) => void startTour(which)} />}
    </ReactFlowProvider>
  );
}
