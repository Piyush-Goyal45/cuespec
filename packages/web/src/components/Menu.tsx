import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Activity, BookOpen, CircleCheck, CircleHelp, CircleX, Download, GraduationCap, Lightbulb, MoreHorizontal, Play, Sparkles, Star, Upload } from 'lucide-react';
import { DOCS, GITHUB, HOSTED, IN_BROWSER, WEBSITE } from '../lib/api';
import { useSpaces } from '../store/spaces';
import { useLive } from '../live/live';
import { simulate } from '../live/simulate';
import { cn } from '../utilities/cn';
import { STEPS_IN } from './tourSteps';

/** Closes a box that is open: a click beside it, or Escape. */
export function useAway(open: boolean, close: () => void) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key !== 'Escape' : root.current?.contains(e.target as Node)) return;
      e.stopPropagation(); // Escape closes this box only
      close();
    };
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', away, true);
    return () => {
      window.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', away, true);
    };
  }, [open, close]);
  return root;
}

interface Item {
  icon: ReactNode;
  label: string;
  about?: string;
  go?: () => void;
  href?: string;
}
function Menu({ name, button, items, tour, look = 'p-1.5' }: { name: string; button: ReactNode; items: Item[]; tour?: string; look?: string }) {
  const [open, setOpen] = useState(false);
  const root = useAway(open, () => setOpen(false));
  const row = 'flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-muted';
  const inside = (i: Item) => (
    <>
      <span className="mt-0.5 shrink-0">{i.icon}</span>
      <span>
        <span className="block text-xs font-medium">{i.label}</span>
        {i.about && <span className="block text-[11px] text-muted-foreground">{i.about}</span>}
      </span>
    </>
  );
  return (
    <div ref={root} className="relative" data-tour={tour}>
      <button onClick={() => setOpen(!open)} title={name} aria-label={name} aria-haspopup="menu" aria-expanded={open} className={cn('block border border-border hover:bg-muted', look)}>
        {button}
      </button>
      {open && (
        <div role="menu" aria-label={name} className="absolute right-0 top-full z-50 mt-1 w-64 border border-border bg-surface py-1 shadow-lg">
          {items.map((i) =>
            i.href ? (
              <a key={i.label} role="menuitem" href={i.href} {...(i.href === GITHUB ? IN_BROWSER : { target: '_blank', rel: 'noreferrer' })} className={row} onClick={() => setOpen(false)}>
                {inside(i)}
              </a>
            ) : (
              <button
                key={i.label}
                role="menuitem"
                className={row}
                onClick={() => {
                  setOpen(false);
                  i.go?.();
                }}
              >
                {inside(i)}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

function pickFile(): void {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  input.onchange = () => input.files?.[0] && void useSpaces.getState().upload(input.files[0]);
  input.click();
}

/** Website only: how a test run looks on the map, with a recorded one. */
export function WatchTests() {
  return (
    <Menu
      name="Watch tests running"
      look="px-2 py-1 text-xs"
      button={
        <span className="flex items-center gap-1.5">
          <Play size={12} style={{ color: 'var(--live)' }} fill="currentColor" className="my-px" /> <span className="hidden whitespace-nowrap lg:inline">Watch tests running</span>
        </span>
      }
      items={[
        { icon: <CircleCheck size={15} style={{ color: 'var(--live)' }} />, label: 'All tests pass', about: 'A real run of 51 tests, in half a minute', go: () => void simulate('passed') },
        { icon: <CircleX size={15} style={{ color: 'var(--live-bad)' }} />, label: 'One test fails', about: 'The 25 tests that need it are blocked', go: () => void simulate('failed') },
      ]}
    />
  );
}

/** What one needs now and then. New things go here, so that the bar stays calm. */
export function MoreMenu() {
  const { download } = useSpaces.getState();
  const lastRun = useLive((s) => !HOSTED && s.run !== null && !s.open);
  return (
    <Menu
      name="More"
      button={<MoreHorizontal size={14} />}
      items={[
        { icon: <Download size={14} />, label: 'Download', about: 'All flows as one file', go: () => void download() },
        { icon: <Upload size={14} />, label: 'Upload a file', about: HOSTED ? 'Look at flows somebody sent you' : 'Adds its sections beside yours', go: pickFile },
        ...(lastRun ? [{ icon: <Activity size={14} />, label: 'Last test run', about: 'Show on the canvas what passed and what didn\'t', go: () => useLive.getState().show() }] : []),
      ]}
    />
  );
}

/** Learning, only for who wants it. On somebody's own computer these open the website. */
export function HelpMenu({ onTour, onTips }: { onTour: (which: 'short' | 'full') => void; onTips: () => void }) {
  const tour = (which: 'short' | 'full') => (HOSTED ? { go: () => onTour(which) } : { href: `${WEBSITE}#${which === 'short' ? 'tutorial' : 'full-tutorial'}` });
  return (
    <Menu
      name="Help"
      tour="help"
      button={<CircleHelp size={14} />}
      items={[
        { icon: <Lightbulb size={14} />, label: 'Quick tips', about: 'What you can do, on one page', go: onTips },
        { icon: <Sparkles size={14} />, label: 'Short interactive tutorial', about: `${STEPS_IN.short} steps`, ...tour('short') },
        { icon: <GraduationCap size={14} />, label: 'Full interactive tutorial', about: `${STEPS_IN.full} steps, everything in brief`, ...tour('full') },
        { icon: <BookOpen size={14} />, label: 'Docs', about: 'Every feature explained', href: DOCS },
        { icon: <Star size={14} />, label: 'Star it on GitHub', about: 'Free and open source', href: GITHUB },
      ]}
    />
  );
}

/** For lists that open under a button. */
export const listBox = (className?: string) => cn('absolute top-full z-50 mt-1 max-h-[60vh] overflow-y-auto border border-border bg-surface py-1 shadow-lg', className);
