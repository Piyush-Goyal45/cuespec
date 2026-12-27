import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { MessageSquare, Plus, Trash2, X } from 'lucide-react';
import { LOOSE_SECTION } from '@cuespec/schema';
import type { CommentFlavor, GraphNode } from '@cuespec/schema';
import { useGraphStore } from '../store/graphStore';
import { isNote, joinId, sectionKey } from '../store/edits';
import { sectionsOn } from '../store/view';
import { nodeHeadline } from '../lib/nodeMeta';
import { cn } from '../utilities/cn';

type NoteKind = 'comment' | 'precondition';

const APPLIES: Record<CommentFlavor, string> = { feature: 'This feature', global: 'Whole project', personal: 'Personal' };
const kindOf = (n: GraphNode) => (n.type === 'comment' ? APPLIES[n.flavor] : 'Starting state');

interface NotesUi {
  /** The box on the map is open. */
  open: boolean;
  /** The note that is being read in full and edited. */
  editing: string | null;
}
export const useNotes = create<NotesUi>(() => ({ open: false, editing: null }));

/** Add a note to a section, and open it where the person can type. */
export async function writeNote(kind: NoteKind, section: string | null): Promise<void> {
  const id = await useGraphStore.getState().addNote(kind, section);
  if (id) useNotes.setState({ open: true, editing: id });
}

const NONE: GraphNode[] = [];
/** The notes of one section. */
function useNotesOf(section: string): GraphNode[] {
  const nodes = useGraphStore((s) => s.content?.docs[sectionKey(s.activeCanvas, section)]?.graph.nodes) ?? NONE;
  return nodes.filter(isNote);
}

function Note({ note, id }: { note: GraphNode; id: string }) {
  const editing = useNotes((s) => s.editing === id);
  const { updateNode, removeItems } = useGraphStore.getState();
  const field = useRef<HTMLTextAreaElement>(null);
  const text = note.type === 'comment' ? note.text : note.type === 'precondition' ? note.describes : '';
  useEffect(() => {
    if (!editing) return;
    field.current?.focus({ preventScroll: true });
    field.current?.scrollIntoView({ block: 'nearest' });
  }, [editing]);

  if (!editing)
    return (
      <button onClick={() => useNotes.setState({ editing: id })} title="Read and edit" className={cn('block w-full border-l-2 px-2 py-1.5 text-left text-xs hover:bg-muted', note.review ? 'border-amber-400' : 'border-faint')}>
        <span className="block text-[10px] text-muted-foreground">
          {kindOf(note)}
          {note.review && <span className="ml-1.5 bg-amber-400 px-1 font-semibold text-black">to review</span>}
        </span>
        <span className="line-clamp-3 leading-snug">{nodeHeadline(note)}</span>
      </button>
    );
  return (
    <div className="border-l-2 border-foreground bg-muted p-2">
      <div className="mb-1 flex items-center gap-1">
        {note.type === 'comment' ? (
          <select
            aria-label="Applies to"
            value={note.flavor}
            onChange={(e) => updateNode(id, (n) => (n.type === 'comment' ? { ...n, flavor: e.target.value as CommentFlavor } : n))}
            className="border border-border bg-surface px-1 py-0.5 text-[11px]"
          >
            {Object.entries(APPLIES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-[11px] text-muted-foreground">Starting state</span>
        )}
        <button
          onClick={() => {
            useNotes.setState({ editing: null });
            void removeItems([id], []);
          }}
          title="Delete this note (Ctrl+Z brings it back)"
          aria-label="Delete this note"
          className="ml-auto p-1 text-muted-foreground hover:text-foreground"
        >
          <Trash2 size={13} />
        </button>
        <button onClick={() => useNotes.setState({ editing: null })} className="border border-border bg-surface px-2 py-0.5 text-[11px] hover:bg-bar">
          Done
        </button>
      </div>
      {note.review && (
        <div className="mb-1 border border-amber-400 bg-warn p-1.5 text-[11px]">
          {note.review}
          <button onClick={() => updateNode(id, (n) => ({ ...n, review: undefined }) as GraphNode)} className="mt-1 block border border-amber-600 bg-surface px-1.5 py-0.5 font-medium hover:bg-warn-hover">
            Mark reviewed
          </button>
        </div>
      )}
      <textarea
        ref={field}
        aria-label="Note"
        rows={3}
        value={text}
        placeholder={note.type === 'comment' ? 'A rule, a reminder or an open question' : 'What must already be true before a flow'}
        onChange={(e) => {
          const v = e.target.value;
          updateNode(id, (n) => (n.type === 'comment' ? { ...n, text: v } : n.type === 'precondition' ? { ...n, describes: v } : n));
        }}
        className="max-h-60 w-full resize-y border border-field-border bg-surface px-2 py-1 text-xs outline-none [field-sizing:content] focus:border-field-border-strong"
      />
    </div>
  );
}

function AddNote({ section }: { section: string }) {
  const style = 'flex items-center gap-0.5 px-1.5 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground';
  const home = section === LOOSE_SECTION ? null : section;
  return (
    <div className="flex">
      <button onClick={() => void writeNote('comment', home)} className={style}>
        <Plus size={12} /> Note
      </button>
      <button onClick={() => void writeNote('precondition', home)} title="What must already be true before a flow" className={style}>
        <Plus size={12} /> Starting state
      </button>
    </div>
  );
}

function NoteList({ section, title }: { section: string; title?: string }) {
  const notes = useNotesOf(section);
  if (section === LOOSE_SECTION && notes.length === 0) return null;
  return (
    <section aria-label={`Notes of ${title ?? section}`} className="space-y-1">
      {title && <h3 className="pt-1 text-[11px] font-semibold">{title}</h3>}
      {notes.map((n) => (
        <Note key={n.id} note={n} id={joinId(section, n.id)} />
      ))}
      <AddNote section={section} />
    </section>
  );
}

/** A button on the map. The notes of what is on the map open in a box under it. */
export function NotesOnMap() {
  const open = useNotes((s) => s.open);
  const content = useGraphStore((s) => s.content);
  const canvas = useGraphStore((s) => s.activeCanvas);
  const only = useGraphStore((s) => (s.viewMode === 'single' ? s.activeId : null));
  if (!content) return null;
  const sections = sectionsOn(content.manifest, canvas).filter((s) => only === null || s.id === only);
  const all = sections.flatMap((s) => content.docs[sectionKey(canvas, s.id)]?.graph.nodes.filter(isNote) ?? []);
  const review = all.some((n) => n.review);
  // the whole map: first the sections that have notes
  const has = (id: string) => content.docs[sectionKey(canvas, id)]?.graph.nodes.some(isNote) ?? false;
  const listed = only !== null ? sections : [...sections.filter((s) => has(s.id)), ...sections.filter((s) => !has(s.id) && s.id !== LOOSE_SECTION)];
  return (
    <div className="relative" data-tour={open ? undefined : 'notes'}>
      <button onClick={() => useNotes.setState({ open: !open, editing: null })} aria-expanded={open} title="Rules, reminders and open questions" className={cn('flex items-center gap-1 border border-border px-2 py-1 text-xs', open ? 'bg-primary text-primary-foreground' : 'bg-surface hover:bg-muted')}>
        <MessageSquare size={13} /> Notes{all.length > 0 && ` ${all.length}`}
        {review && <span title="A note waits for your review" className="ml-0.5 h-2 w-2 bg-amber-400" />}
      </button>
      {open && (
        <aside aria-label="Notes" data-tour="notes" className="nowheel nodrag nopan absolute right-0 top-full mt-1 flex max-h-[65vh] w-80 flex-col border border-border bg-surface shadow-lg">
          <div className="flex items-center border-b border-border px-3 py-1.5 text-xs font-semibold">
            Notes
            <button onClick={() => useNotes.setState({ open: false, editing: null })} aria-label="Close the notes" className="ml-auto p-0.5 text-muted-foreground hover:text-foreground">
              <X size={14} />
            </button>
          </div>
          <div className="space-y-2 overflow-y-auto p-2">
            {listed.map((s) => (
              <NoteList key={s.id} section={s.id} {...(only === null ? { title: s.id === LOOSE_SECTION ? 'In no section' : s.title } : {})} />
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}
