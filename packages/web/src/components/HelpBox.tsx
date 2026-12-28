import { X } from 'lucide-react';
import { HOSTED } from '../lib/api';

const TIPS: [string, string][] = [
  ['Look around', 'Pick a section on the left, or "All sections" for everything at once. You can edit in both. Double-click a card to zoom in on it.'],
  ['Add', 'Cards go into the section or group you have selected. With nothing selected on the canvas, a card belongs to no section.'],
  ['Edit', 'Click a card, a box name or a line and change it on the right. Delete removes it.'],
  ['Connect', 'Drag from a dot on one card to another card.'],
  ['Move', 'Drag a card anywhere; it stays there. Drop it on another section or group and it belongs to that one.'],
  ['Review', `A yellow card waits for you: read why on the right, then press "Mark reviewed"${HOSTED ? '' : ' and Save'}.`],
  ['Notes', 'Rules, reminders and open questions are not among the cards. The Notes button above the canvas opens them; add yours there.'],
  ['Compare', `Choose two versions${HOSTED ? '' : ': a branch, a commit, the saved files or your unsaved edits'}. It only looks and changes nothing.`],
  ...(HOSTED ? [] : ([['Watch tests', 'While tests run on this computer, the canvas shows it by itself: a card gets its colours when its test runs, a check mark when it passed, and a red line when it failed. What stays grey is waiting or blocked. Click a card for its result. Afterwards: ⋯, "Last test run".']] as [string, string][])),
  ['Light or dark', 'The moon or sun at the top right switches. Until you choose, it follows your computer.'],
  ['Share', `The ⋯ menu downloads all flows as one file. ${HOSTED ? 'Upload such a file to look at it here.' : 'Uploading such a file adds its sections beside yours.'}`],
  ['Undo', 'Ctrl+Z takes back any change, Ctrl+Y brings it back.'],
  ['Too crowded?', 'Every card is shown. Ask your AI agent to hide some, for example "hide the archive flows". A "Show detail" button then brings them back.'],
  ['Auto-layout', 'Arranges everything again and forgets the places you chose.'],
];

export function HelpBox({ onClose }: { onClose: () => void }) {
  return (
    <aside aria-label="Quick tips" className="absolute bottom-4 left-16 z-10 max-h-[70%] w-80 overflow-y-auto border border-border bg-surface shadow-lg">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-xs font-semibold">Quick tips</span>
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
    </aside>
  );
}
