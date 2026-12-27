import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen, Bot, Check, ChevronDown, Download, ExternalLink, FolderOpen, GraduationCap, History, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { STORY } from '../lib/api';
import { useGraphStore } from '../store/graphStore';
import { isMine, useSpaces } from '../store/spaces';
import { cn } from '../utilities/cn';
import { pickFile } from './Dialogs';

export const FORKFUL_SITE = 'https://cuespec-forkful.vercel.app';

const row = 'flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-muted';
const Head = ({ children }: { children: ReactNode }) => <div className="px-3 pb-1 pt-2 text-[11px] font-semibold text-muted-foreground">{children}</div>;

/** Which flows are open, and everything one can do with a whole set of flows. */
export function FlowsMenu({ onTour }: { onTour: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { current, mine, toDownload } = useSpaces();
  const name = useGraphStore((s) => s.content?.manifest.project);
  const own = isMine(current);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', away);
    return () => {
      window.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', away);
    };
  }, [open]);

  const item = (icon: ReactNode, label: ReactNode, go: () => void, className?: string) => (
    <button
      role="menuitem"
      className={cn(row, className)}
      onClick={() => {
        setOpen(false);
        go();
      }}
    >
      {icon}
      <span className="min-w-0 truncate">{label}</span>
    </button>
  );
  const { ask, download, open: show } = useSpaces.getState();
  const here = (id: string) => (id === current ? <Check size={14} className="shrink-0" /> : <span className="w-3.5 shrink-0" />);

  return (
    <div ref={root} className="relative" data-tour="flows">
      <button onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} title="Your flows, the example and the tutorial" className="flex max-w-72 items-center gap-1 border border-border px-2 py-1 text-xs hover:bg-muted">
        <span className="truncate">{own ? name : 'Example: Forkful'}</span> <ChevronDown size={13} className="shrink-0" />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-50 mt-1 max-h-[80vh] w-72 overflow-y-auto border border-border bg-surface pb-1 shadow-lg">
          <Head>My flows</Head>
          {mine.map((m) => (
            <div key={m.id}>{item(here(m.id), m.name, () => void show(m.id))}</div>
          ))}
          {item(<Bot size={14} className="shrink-0" />, 'Map my app with my AI', () => ask('ai'))}
          {item(<Plus size={14} className="shrink-0" />, 'Start from scratch', () => ask('new'))}
          {item(<FolderOpen size={14} className="shrink-0" />, 'Open a downloaded file', pickFile)}
          <div className="mt-1 border-t border-border" />
          <Head>{own ? `"${name}"` : 'This example'}</Head>
          {item(<Download size={14} className="shrink-0" />, toDownload ? 'Download (has new changes)' : 'Download', () => void download())}
          {item(<History size={14} className="shrink-0" />, 'Keep this version', () => ask('version'))}
          {own && item(<Pencil size={14} className="shrink-0" />, 'Rename', () => ask('rename'))}
          {own ? item(<Trash2 size={14} className="shrink-0" />, 'Delete', () => ask('delete'), 'text-danger-text') : item(<RotateCcw size={14} className="shrink-0" />, 'Put the example back as it was', () => ask('fresh'))}
          <div className="mt-1 border-t border-border" />
          <Head>Learn</Head>
          {item(<GraduationCap size={14} className="shrink-0" />, 'Start the tutorial', onTour)}
          {item(here('example'), 'Example: Forkful, a food delivery app', () => void show('example'))}
          <a role="menuitem" href={FORKFUL_SITE} target="_blank" rel="noreferrer" className={row} onClick={() => setOpen(false)}>
            <ExternalLink size={14} className="shrink-0" /> The Forkful website itself
          </a>
          <a role="menuitem" href={STORY} target="_blank" rel="noreferrer" className={row} onClick={() => setOpen(false)}>
            <BookOpen size={14} className="shrink-0" /> The whole idea as a story
          </a>
        </div>
      )}
    </div>
  );
}
