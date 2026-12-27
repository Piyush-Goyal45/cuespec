import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen, Bot, Check, Compass, Copy, Download, GraduationCap, Pencil, X } from 'lucide-react';
import { outlinePrompt } from '@cuespec/schema';
import { STORY } from '../lib/api';
import { parseFlows, starter } from '../lib/hosted';
import { useGraphStore } from '../store/graphStore';
import { isMine, useSpaces } from '../store/spaces';
import { cn } from '../utilities/cn';

const close = () => useSpaces.getState().ask(null);
const main = 'flex items-center gap-1.5 bg-primary px-3 py-1.5 text-xs text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40';
const other = 'flex items-center gap-1.5 border border-border bg-surface px-3 py-1.5 text-xs hover:bg-muted';
const field = 'w-full border border-field-border px-2 py-1.5 text-sm outline-none focus:border-field-border-strong';

function Box({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    (ref.current?.querySelector<HTMLElement>('[data-first]') ?? ref.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
      if (e.key !== 'Tab' || !ref.current) return;
      const stops = [...ref.current.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea, a[href]')];
      const [first, last] = [stops[0], stops.at(-1)];
      if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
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
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={cn('flex max-h-full w-full flex-col border border-border bg-surface shadow-lg outline-none', wide ? 'max-w-2xl' : 'max-w-md')}>
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button onClick={close} aria-label="Close" className="p-0.5 text-muted-foreground hover:text-foreground">
            <X size={15} />
          </button>
        </div>
        <div className="min-h-0 space-y-3 overflow-y-auto p-4 text-sm">{children}</div>
      </div>
    </div>
  );
}

const Choice = ({ icon, title, about, onClick, best }: { icon: ReactNode; title: string; about: string; onClick: () => void; best?: boolean }) => (
  <button onClick={onClick} className={cn('flex w-full items-start gap-3 border p-3 text-left hover:bg-muted', best ? 'border-field-border bg-muted' : 'border-border')}>
    <span className="mt-0.5 shrink-0">{icon}</span>
    <span>
      <span className="block text-sm font-semibold">{title}</span>
      <span className="block text-xs text-muted-foreground">{about}</span>
    </span>
  </button>
);

/** After the tutorial, and also after skipping it. */
function Welcome() {
  const { ask, open } = useSpaces.getState();
  return (
    <Box title="Now it's your turn">
      <p>
        What you saw is an <b>example</b>: Forkful, a made-up food delivery app. It is only there to show you how things work. Your own app gets its own map, and the two never mix.
      </p>
      <Choice best icon={<Bot size={18} />} title="Map my app with my AI" about="Copy one message into any AI chat. It draws the map, you check it. The quickest way." onClick={() => ask('ai')} />
      <Choice icon={<Pencil size={18} />} title="Draw my own from scratch" about="Start with one small flow and add cards yourself." onClick={() => ask('new')} />
      <Choice icon={<Compass size={18} />} title="Look around the example" about="Click and change anything. You can put it back at any time." onClick={() => void open('example')} />
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <GraduationCap size={14} className="mt-0.5 shrink-0" /> The tutorial and the example are always in the menu at the top left.
      </p>
    </Box>
  );
}

/** A phone: the map needs room, the story doesn't. */
function SmallScreen() {
  return (
    <Box title="This map needs a bigger screen">
      <p>CueSpec Canvas is made for a computer. Open this page there to walk through the tutorial and draw your own map.</p>
      <p>On your phone you can already read the whole idea, with pictures.</p>
      <div className="flex gap-2">
        <a href={STORY} className={main}>
          <BookOpen size={14} /> Read the story
        </a>
        <button onClick={close} className={other}>
          Look anyway
        </button>
      </div>
    </Box>
  );
}

function NewFlows() {
  const [name, setName] = useState('');
  const go = () => name.trim() && void useSpaces.getState().create(starter(name.trim()));
  return (
    <Box title="Start your own flows">
      <label className="block">
        <span className="text-xs text-muted-foreground">What is your app called?</span>
        <input data-first className={cn(field, 'mt-1')} value={name} maxLength={80} placeholder="My app" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
      </label>
      <p className="text-xs text-muted-foreground">You get one small flow to begin with. Everything you do is kept in this browser, all by itself.</p>
      <div className="flex gap-2">
        <button onClick={go} disabled={!name.trim()} className={main}>
          Start
        </button>
        <button onClick={() => useSpaces.getState().ask('ai')} className={other}>
          <Bot size={14} /> Let my AI draw it instead
        </button>
      </div>
    </Box>
  );
}

function useCopy(): [boolean, (text: string) => void] {
  const [done, setDone] = useState(false);
  const copy = (text: string) => {
    const old = () => {
      // a browser without clipboard access
      const area = Object.assign(document.createElement('textarea'), { value: text });
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    };
    void (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('none'))).catch(old).then(() => {
      setDone(true);
      setTimeout(() => setDone(false), 2500);
    });
  };
  return [done, copy];
}

const Step = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => (
  <div className="flex gap-3">
    <span className="flex h-6 w-6 shrink-0 items-center justify-center bg-muted text-xs font-semibold">{n}</span>
    <div className="min-w-0 flex-1 space-y-1.5">
      <div className="text-sm font-semibold">{title}</div>
      {children}
    </div>
  </div>
);

function StartWithAI() {
  const [about, setAbout] = useState('');
  const [answer, setAnswer] = useState('');
  const [problem, setProblem] = useState('');
  const [copied, copy] = useCopy();
  const [copiedProblem, copyProblem] = useCopy();
  const make = async () => {
    setProblem('');
    try {
      await useSpaces.getState().create(parseFlows(answer));
      const cards = Object.values(useGraphStore.getState().content?.docs ?? {}).flatMap((d) => d.graph.nodes);
      const questions = cards.filter((n) => n.review).length;
      useGraphStore.setState({ notice: questions ? `Your map is ready. ${questions === 1 ? 'One card is yellow: your AI has a question there.' : `${questions} cards are yellow: your AI has questions there.`} Click one, answer it, and press "Mark reviewed".` : 'Your map is ready. Read the cards one by one and correct what is wrong: you decide what your app must do.' });
    } catch (error: unknown) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <Box title="Map my app with my AI" wide>
      <Step n={1} title="What is your app? (one or two sentences)">
        <textarea data-first aria-label="What is your app?" rows={2} className={cn(field, 'resize-y')} value={about} onChange={(e) => setAbout(e.target.value)} placeholder="Neighbours lend tools to each other. There are lenders, borrowers and an admin." />
      </Step>
      <Step n={2} title="Copy this message into your AI">
        <p className="text-xs text-muted-foreground">Any AI chat works. A coding agent that can read your project works even better.</p>
        <button onClick={() => copy(outlinePrompt(about))} className={main}>
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied. Now paste it into your AI' : 'Copy the message'}
        </button>
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">See what it says</summary>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap border border-border p-2 font-sans">{outlinePrompt(about)}</pre>
        </details>
      </Step>
      <Step n={3} title="Paste its answer here">
        <textarea aria-label="The answer of your AI" rows={5} className={cn(field, 'resize-y font-mono text-xs')} value={answer} onChange={(e) => (setAnswer(e.target.value), setProblem(''))} placeholder={'{ "app": …'} />
        {problem && (
          <div role="alert" className="space-y-1.5 border border-amber-500 bg-warn p-2 text-xs">
            <div>That didn&apos;t work: {problem}.</div>
            <button onClick={() => copyProblem(`Your JSON could not be read: ${problem}. Please send the whole JSON again, corrected, in one code block.`)} className={other}>
              {copiedProblem ? <Check size={13} /> : <Copy size={13} />} {copiedProblem ? 'Copied' : 'Copy this for your AI, so it can fix it'}
            </button>
          </div>
        )}
        <button onClick={() => void make()} disabled={!answer.trim()} className={main}>
          Make my map
        </button>
      </Step>
      <p className="text-xs text-muted-foreground">Nothing is sent anywhere from this page: the message goes to your AI only when you paste it there.</p>
    </Box>
  );
}

function NameIt({ what }: { what: 'version' | 'rename' }) {
  const now = useGraphStore((s) => s.content?.manifest.project ?? '');
  const [name, setName] = useState(what === 'rename' ? now : '');
  const go = async () => {
    if (!name.trim()) return;
    close();
    await (what === 'rename' ? useSpaces.getState().rename(name.trim()) : useSpaces.getState().keepVersion(name.trim())).catch((e: unknown) => useGraphStore.setState({ error: String(e) }));
  };
  return (
    <Box title={what === 'rename' ? 'Rename these flows' : 'Keep this version'}>
      {what === 'version' && <p>It is like taking a photo of your map. Later, press Compare to see what changed since then.</p>}
      <label className="block">
        <span className="text-xs text-muted-foreground">{what === 'rename' ? 'New name' : 'Name for this version'}</span>
        <input data-first className={cn(field, 'mt-1')} value={name} maxLength={80} placeholder={what === 'rename' ? '' : 'Before gift cards'} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void go()} />
      </label>
      <button onClick={() => void go()} disabled={!name.trim()} className={main}>
        {what === 'rename' ? 'Rename' : 'Keep it'}
      </button>
    </Box>
  );
}

/** The two things that can't be taken back. */
function Sure({ what }: { what: 'delete' | 'fresh' }) {
  const name = useGraphStore((s) => s.content?.manifest.project ?? '');
  return (
    <Box title={what === 'delete' ? `Delete "${name}"?` : 'Put the example back as it was?'}>
      <p>{what === 'delete' ? 'These flows and their versions disappear from this browser. This can\'t be undone. Download them first if you may need them again.' : 'Your changes to the example disappear. Your own flows stay as they are.'}</p>
      <div className="flex flex-wrap gap-2">
        {what === 'delete' && (
          <button data-first onClick={() => void useSpaces.getState().download()} className={other}>
            <Download size={14} /> Download first
          </button>
        )}
        <button onClick={() => void useSpaces.getState().remove()} className="border border-red-700 bg-red-700 px-3 py-1.5 text-xs text-white hover:opacity-90">
          {what === 'delete' ? 'Delete for good' : 'Put it back'}
        </button>
        <button onClick={close} className={other}>
          Cancel
        </button>
      </div>
    </Box>
  );
}

export function Dialogs() {
  const dialog = useSpaces((s) => s.dialog);
  const current = useSpaces((s) => s.current);
  switch (dialog) {
    case 'welcome':
      return <Welcome />;
    case 'small':
      return <SmallScreen />;
    case 'new':
      return <NewFlows />;
    case 'ai':
      return <StartWithAI />;
    case 'version':
    case 'rename':
      return <NameIt what={dialog} />;
    case 'delete':
      return isMine(current) ? <Sure what="delete" /> : null;
    case 'fresh':
      return <Sure what="fresh" />;
    default:
      return null;
  }
}

/** Open a downloaded file. */
export function pickFile(): void {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  input.onchange = () => input.files?.[0] && void useSpaces.getState().openFile(input.files[0]);
  input.click();
}
