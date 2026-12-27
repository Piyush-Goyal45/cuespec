import { useState } from 'react';
import type { ReactNode } from 'react';
import { Check, ChevronDown, GitBranch, GitCommitHorizontal, History, PencilLine, Save } from 'lucide-react';
import { HOSTED } from '../lib/api';
import { useCompareStore, versionName } from '../store/compareStore';
import type { VersionId } from '../store/compareStore';
import { cn } from '../utilities/cn';
import { listBox, useAway } from './Menu';

/** Choose one of the two versions. It looks like something to click, and says what kind of version is chosen. */
export function VersionPicker({ side, label }: { side: 'from' | 'to'; label: string }) {
  const value = useCompareStore((s) => s[side]);
  const versions = useCompareStore((s) => s.versions);
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState('');
  const root = useAway(open, () => setOpen(false));

  const icon = (v: VersionId): ReactNode => {
    if (v === 'now') return <PencilLine size={14} />;
    if (v === 'saved') return <Save size={14} />;
    if (v.startsWith('kept:')) return <History size={14} />;
    return versions?.branches.includes(v.slice(4)) ? <GitBranch size={14} /> : <GitCommitHorizontal size={14} />;
  };
  const groups: [string, { id: VersionId; name: string; about?: string }[]][] = [
    [HOSTED ? 'Versions' : 'On this computer', [...(versions?.kept ?? []).map((k) => ({ id: `kept:${k.id}`, name: k.name })), { id: 'now', name: versionName('now', versions) }, ...(HOSTED ? [] : [{ id: 'saved', name: versionName('saved', versions) }])]],
    ['Branches', (versions?.branches ?? []).map((b) => ({ id: `git:${b}`, name: b, ...(b === versions?.current ? { about: 'you are here' } : {}) }))],
    ['Commits that changed the flows', versions?.commits.length ? [{ id: 'git:HEAD', name: versionName('git:HEAD', versions) }, ...versions.commits.map((c) => ({ id: `git:${c.ref}`, name: c.subject, about: c.date }))] : []],
  ];
  const wanted = find.trim().toLowerCase();
  const many = groups.reduce((n, [, list]) => n + list.length, 0) > 10;

  return (
    <div ref={root} className="relative min-w-0">
      <button
        onClick={() => (setFind(''), setOpen(!open))}
        aria-label={`${label}: ${versionName(value, versions)}. Choose another version`}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn('flex w-64 min-w-0 items-center gap-2 border bg-surface px-2.5 py-1.5 text-left hover:border-muted-foreground', open ? 'border-field-border-strong' : 'border-field-border')}
      >
        <span className="shrink-0 text-[11px] text-muted-foreground">{label}</span>
        <span className="shrink-0">{icon(value)}</span>
        <span className="min-w-0 flex-1 truncate text-xs">{versionName(value, versions)}</span>
        <ChevronDown size={14} className="shrink-0" />
      </button>
      {open && (
        <div role="listbox" aria-label={`Version for "${label}"`} className={listBox('left-0 w-80')}>
          {many && <input autoFocus aria-label="Find a version" placeholder="Find a branch or commit" value={find} onChange={(e) => setFind(e.target.value)} className="mb-1 w-full border-b border-border px-3 py-1.5 text-xs outline-none" />}
          {groups.map(([title, list]) => {
            const shown = list.filter((v) => !wanted || v.name.toLowerCase().includes(wanted));
            return shown.length ? (
              <div key={title}>
                <div className="px-3 pb-0.5 pt-1.5 text-[11px] text-muted-foreground">{title}</div>
                {shown.map((v) => (
                  <button
                    key={v.id}
                    role="option"
                    aria-selected={v.id === value}
                    onClick={() => {
                      setOpen(false);
                      void useCompareStore.getState().choose(side, v.id);
                    }}
                    className={cn('flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-muted', v.id === value && 'bg-muted')}
                  >
                    <span className="shrink-0">{icon(v.id)}</span>
                    <span className="min-w-0 flex-1 truncate">{v.name}</span>
                    {v.about && <span className="shrink-0 text-[11px] text-muted-foreground">{v.about}</span>}
                    {v.id === value && <Check size={13} className="shrink-0" />}
                  </button>
                ))}
              </div>
            ) : null;
          })}
        </div>
      )}
    </div>
  );
}
