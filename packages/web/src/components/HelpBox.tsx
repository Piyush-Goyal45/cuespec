import { X } from 'lucide-react';
import { HOSTED, STORY } from '../lib/api';

const TIPS: [string, string][] = [
  ['Look around', 'Pick a section on the left, or "All sections" for the whole map. You can edit in both. Double-click a card to zoom in on it.'],
  ['Add', 'Cards go into the section or group you have selected. With nothing selected on the map, a card belongs to no section.'],
  ['Edit', 'Click a card, a box name or a line and change it on the right. Delete removes it.'],
  ['Connect', 'Drag from a dot on one card to another card.'],
  ['Move', 'Drag a card anywhere; it stays there. Drop it on another section or group and it belongs to that one.'],
  ['Review', 'A yellow card waits for you: read why on the right, then "Mark reviewed" and Save.'],
  ['Notes', 'Rules, reminders and open questions are not on the map. The Notes button above it opens them; add yours there.'],
  ['Compare', `See what is different between two versions: ${HOSTED ? 'one you kept by name, or how it is now' : 'a branch, a commit, the saved files or your unsaved edits'}. It only looks and changes nothing.`],
  ['Light or dark', 'The moon or sun at the top right switches. Until you choose, it follows your computer.'],
  ['Undo', 'Ctrl+Z takes back any change, Ctrl+Y brings it back.'],
  ['Too crowded?', 'Every card is shown. Ask your AI agent to hide some, for example "hide the archive flows". A "Show detail" button then brings them back.'],
  ['Auto-layout', 'Arranges everything again and forgets the places you chose.'],
];

export function HelpBox({ onClose, onTour }: { onClose: () => void; onTour?: () => void }) {
  return (
    <aside aria-label="How the canvas works" className="absolute bottom-4 left-16 z-10 max-h-[70%] w-80 overflow-y-auto border border-border bg-surface shadow-lg">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-xs font-semibold">How the canvas works</span>
        <button onClick={onClose} aria-label="Close" className="p-0.5 text-muted-foreground hover:text-foreground">
          <X size={14} />
        </button>
      </div>
      <dl className="space-y-1.5 px-3 py-2 text-xs">
        {TIPS.map(([what, how]) => (
          <div key={what}>
            <dt className="inline font-semibold">{what}
              {what.endsWith('?') ? ' ' : '. '}
            </dt>
            <dd className="inline text-muted-foreground">{how}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-3 border-t border-border px-3 py-2 text-xs">
        {onTour && (
          <button onClick={onTour} className="font-medium underline">
            Start the tutorial
          </button>
        )}
        <a href={STORY} target="_blank" rel="noreferrer" className="font-medium underline">
          The whole idea as a story
        </a>
      </div>
      <div className="border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">Closed it? The ? at the top brings it back.</div>
    </aside>
  );
}
