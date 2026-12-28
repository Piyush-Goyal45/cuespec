import { useEffect, useRef, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { ChevronDown, Plus } from 'lucide-react';
import { LOOSE_SECTION } from '@cuespec/schema';
import { useGraphStore } from '../store/graphStore';
import { splitId } from '../store/edits';
import { boxName, isBox } from '../store/view';
import type { AddKind, GraphStore } from '../store/types';
import { NODE_TYPE_META } from '../lib/nodeMeta';
import { writeNote } from './NotesPanel';

const CARDS = ['action', 'looper', 'workflow-start', 'workflow-end', 'credential', 'reference', 'comment', 'precondition'] as const;

/** The section the next card goes to. null = none. */
function sectionFor(s: GraphStore): string | null {
  const id = s.selectedId;
  const own = id && isBox(id) ? (boxName(id).includes('::') ? splitId(boxName(id)).section : boxName(id)) : id && splitId(id).section !== LOOSE_SECTION ? splitId(id).section : null;
  return own ?? (s.viewMode === 'single' ? s.activeId : null);
}

/** Where the next card goes, in words. */
function goesTo(s: GraphStore): string {
  const title = (id: string) => s.content?.manifest.sections.find((x) => x.id === id && (x.canvas ?? null) === s.activeCanvas)?.title ?? id;
  const id = s.selectedId;
  if (id && isBox(id)) {
    const name = boxName(id);
    return name.includes('::') ? `${title(splitId(name).section)}, group ${splitId(name).id}` : title(name);
  }
  if (id && splitId(id).section !== LOOSE_SECTION) return title(splitId(id).section);
  return s.viewMode === 'single' && s.activeId ? title(s.activeId) : 'the canvas, in no section';
}

export function AddMenu() {
  const [open, setOpen] = useState(false);
  const add = useGraphStore((s) => s.add);
  const where = useGraphStore(goesTo);
  const flow = useReactFlow();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', close);
    };
  }, [open]);

  const pick = (kind: AddKind) => {
    setOpen(false);
    if (kind === 'comment' || kind === 'precondition') return void writeNote(kind, sectionFor(useGraphStore.getState()));
    const map = document.querySelector('.react-flow')?.getBoundingClientRect();
    void add(kind, map ? flow.screenToFlowPosition({ x: map.left + map.width / 2, y: map.top + map.height / 2 }) : { x: 0, y: 0 });
  };
  const item = (kind: AddKind, label: string, about: string, colour: string) => (
    <button key={kind} role="menuitem" onClick={() => pick(kind)} className="flex w-full items-start gap-2 px-3 py-1.5 text-left hover:bg-muted">
      <span className="mt-1 h-2.5 w-2.5 shrink-0" style={{ backgroundColor: colour }} />
      <span>
        <span className="block text-xs font-medium">{label}</span>
        <span className="block text-[11px] text-muted-foreground">{about}</span>
      </span>
    </button>
  );

  return (
    <div ref={root} className="relative">
      <button onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} className="flex items-center gap-1 border border-border px-2 py-1 text-xs hover:bg-muted">
        <Plus size={14} /> Add <ChevronDown size={12} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-1 w-72 border border-border bg-surface py-1 shadow-lg">
          <div className="border-b border-border px-3 py-1.5 text-[11px] text-muted-foreground">
            Goes to: <span className="font-medium text-foreground">{where}</span>
          </div>
          {CARDS.map((kind) => item(kind, NODE_TYPE_META[kind].label, NODE_TYPE_META[kind].about, NODE_TYPE_META[kind].accent))}
          <div className="my-1 border-t border-border" />
          {item('group', 'Group', 'A box inside a section, for cards that belong together', '#cbd5e1')}
          {item('section', 'Section', 'A new feature, with its own box and file', '#e2e8f0')}
        </div>
      )}
    </div>
  );
}
