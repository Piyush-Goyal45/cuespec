import { MessageSquare } from 'lucide-react';
import { useGraphStore } from '../store/graphStore';

const FLAVOR_LABEL: Record<string, string> = { global: '!! global', feature: '! feature', personal: 'personal' };

export function NotesPanel() {
  const notes = useGraphStore((s) => s.notes);
  if (notes.length === 0) return null;

  return (
    <div className="border-t border-border">
      <div className="flex items-center gap-1 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <MessageSquare size={13} /> Notes &amp; preconditions ({notes.length})
      </div>
      <ul className="max-h-72 overflow-y-auto px-2 pb-2">
        {notes.map((note) => (
          <li key={note.id} className="mb-1 border border-border p-1.5 text-xs">
            <div className="mb-0.5 text-[10px] uppercase text-muted-foreground">
              {note.type === 'comment' ? FLAVOR_LABEL[note.flavor] ?? note.flavor : 'precondition'}
            </div>
            <div className="leading-snug">{note.type === 'comment' ? note.text : note.type === 'precondition' ? note.describes : ''}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
