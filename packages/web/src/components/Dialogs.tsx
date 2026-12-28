import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowRight, BookOpen, Check, Compass, Copy, ExternalLink, GraduationCap, X } from 'lucide-react';
import { DOCS, GITHUB, IN_BROWSER } from '../lib/api';
import { useSpaces } from '../store/spaces';
import { cn } from '../utilities/cn';
import { STEPS_IN } from './tourSteps';

const close = () => useSpaces.getState().ask(null);
const main = 'inline-flex items-center gap-1.5 border border-primary bg-primary px-3 py-1.5 text-xs text-primary-foreground hover:opacity-90';
const other = 'inline-flex items-center gap-1.5 border border-border bg-surface px-3 py-1.5 text-xs hover:bg-muted';

/** What a person gives their AI coding agent. The same words as in the README. */
const INSTALL = `Set up CueSpec in this project. Clone https://github.com/Piyush-Goyal45/cuespec next to it (as ../cuespec), then read ../cuespec/skills/start/SKILL.md and follow it.`;

function Box({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
      if (e.key !== 'Tab' || !ref.current) return;
      const stops = [...ref.current.querySelectorAll<HTMLElement>('button, a[href]')];
      const [first, last] = [stops[0], stops.at(-1)];
      const now = document.activeElement;
      if (e.shiftKey ? now === first || now === ref.current : now === last) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="flex max-h-full w-full max-w-md flex-col border border-border bg-surface shadow-lg outline-none">
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={close} aria-label="Close" className="p-0.5 text-muted-foreground hover:text-foreground">
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-auto px-5 pb-5 pt-2 text-sm">{children}</div>
      </div>
    </div>
  );
}

function GetIt() {
  const [copied, setCopied] = useState(false);
  const text = useRef<HTMLParagraphElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(INSTALL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // no access to the clipboard: select it, so that Ctrl+C works
      if (text.current) window.getSelection()?.selectAllChildren(text.current);
    }
  };
  return (
    <Box title="Use CueSpec on your own app">
      <p className="text-muted-foreground">It runs on your computer, next to your code. Free and open source.</p>
      <div className="space-y-2">
        <div className="text-xs font-semibold">Paste this into your AI coding agent</div>
        <p ref={text} className="border border-border bg-muted p-3 font-mono text-xs leading-relaxed">
          {INSTALL}
        </p>
        <button onClick={() => void copy()} className={main}>
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <ul className="space-y-1.5 text-xs text-muted-foreground">
        <li>
          <b className="text-foreground">CueSpec Canvas:</b> your agent sets it up, draws your flows, and asks you what it can&apos;t know.
        </li>
        <li>
          <b className="text-foreground">CueSpec QA:</b> try it too. It turns the same flows into tests, whenever you like.
        </li>
      </ul>
      <p className="text-xs text-muted-foreground">CueSpec isn&apos;t in the cloud yet, so your agent can&apos;t connect to this website directly.</p>
      <div className="border-t border-border pt-3">
        <a href={GITHUB} {...IN_BROWSER} className="inline-flex items-center gap-1.5 text-xs underline">
          <ExternalLink size={13} /> Prefer to do it by hand? See GitHub
        </a>
      </div>
    </Box>
  );
}

const Row = ({ icon, label, about, go, href }: { icon: ReactNode; label: string; about: string; go?: () => void; href?: string }) => {
  const inside = (
    <>
      <span className="shrink-0">{icon}</span>
      <span className="font-medium">{label}</span>
      <span className="ml-auto text-xs text-muted-foreground">{about}</span>
    </>
  );
  const row = 'flex w-full items-center gap-2.5 border-t border-border py-2.5 text-left text-sm hover:bg-muted';
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={row}>
      {inside}
    </a>
  ) : (
    <button onClick={go} className={row}>
      {inside}
    </button>
  );
};

/** After a tutorial, also after skipping it. */
function Done({ onTour, sawAll }: { onTour: (which: 'short' | 'full') => void; sawAll: boolean }) {
  return (
    <Box title="That was an example">
      <p>Want this for your own app?</p>
      <button onClick={() => useSpaces.getState().ask('get')} className={cn(main, 'px-4 py-2 text-sm')}>
        Get CueSpec <ArrowRight size={15} />
      </button>
      <div>
        <Row icon={<Compass size={15} />} label="Try the example" about="play with it yourself" go={close} />
        {!sawAll && <Row icon={<GraduationCap size={15} />} label="Full interactive tutorial" about={`${STEPS_IN.full} steps`} go={() => (close(), onTour('full'))} />}
        <Row icon={<BookOpen size={15} />} label="Docs" about="every feature explained" href={DOCS} />
      </div>
    </Box>
  );
}

function SmallScreen() {
  return (
    <Box title="CueSpec Canvas needs a bigger screen">
      <p>Open this page on a computer to try it. On your phone you can read how it works.</p>
      <div className="flex flex-wrap gap-2">
        <a href={DOCS} className={main}>
          <BookOpen size={14} /> Read the docs
        </a>
        <button onClick={close} className={other}>
          Look anyway
        </button>
      </div>
    </Box>
  );
}

function Replace() {
  const waiting = useSpaces((s) => s.waiting);
  return (
    <Box title="Replace the file you opened before?">
      <p>This page holds one uploaded file at a time. Changes you made to the earlier one are lost, unless you downloaded it.</p>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => waiting && void useSpaces.getState().upload(waiting, true)} className={main}>
          Replace it
        </button>
        <button onClick={close} className={other}>
          Cancel
        </button>
      </div>
    </Box>
  );
}

export function Dialogs({ onTour }: { onTour: (which: 'short' | 'full') => void }) {
  const dialog = useSpaces((s) => s.dialog);
  if (dialog === 'get') return <GetIt />;
  if (dialog === 'done' || dialog === 'done-full') return <Done onTour={onTour} sawAll={dialog === 'done-full'} />;
  if (dialog === 'small') return <SmallScreen />;
  return dialog === 'replace' ? <Replace /> : null;
}
