import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { create } from 'zustand';
import { ChevronRight, Trash2, Plus } from 'lucide-react';
import type { CommentFlavor, GraphNode, NodeKind, NodeStatus } from '@cuespec/schema';
import { LOOSE_SECTION } from '@cuespec/schema';
import { useGraphStore } from '../store/graphStore';
import { groupsOf, sectionKey, splitId } from '../store/edits';
import { boxName, isBox, sectionsOn } from '../store/view';
import { HOSTED } from '../lib/api';
import { LiveResults } from '../live/LiveLayer';
import { NODE_TYPE_META, nodeHeadline } from '../lib/nodeMeta';
import type { FieldProps, SelectProps, ExpectedEditorProps } from './types';

function Field({ label, value, onChange, multiline, mono, placeholder }: FieldProps) {
  const className = `mt-1 w-full border border-border px-2 py-1 text-xs ${mono ? 'font-mono' : ''}`;
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      {multiline ? (
        <textarea className={`${className} [field-sizing:content] max-h-[60vh] resize-y`} rows={3} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className={className} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

/** A comma-separated list. It is taken over when the person leaves the field, so typing a comma is not in the way. */
function ListField({ label, value, placeholder, onChange }: { label: string; value: string[] | undefined; placeholder: string; onChange: (v: string[] | undefined) => void }) {
  const joined = (value ?? []).join(', ');
  const [text, setText] = useState(joined);
  useEffect(() => setText(joined), [joined]);
  const apply = () => {
    const list = text.split(',').map((x) => x.trim()).filter(Boolean);
    if (list.join(', ') !== joined) onChange(list.length ? list : undefined);
  };
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      <input className="mt-1 w-full border border-border px-2 py-1 font-mono text-xs" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={apply} onKeyDown={(e) => e.key === 'Enter' && apply()} />
    </label>
  );
}

/** What one needs now and then, at the end and closed. Open stays open for the next card too, until it is closed. */
const useMore = create<{ open: boolean }>(() => ({ open: false }));
function More({ hint, children }: { hint: string; children: ReactNode }) {
  const open = useMore((s) => s.open);
  return (
    <div className="border-t border-border pt-2">
      <button onClick={() => useMore.setState({ open: !open })} aria-expanded={open} className="flex w-full items-center gap-1.5 py-1 text-left text-xs text-muted-foreground hover:text-foreground">
        <ChevronRight size={14} className={`shrink-0 transition-transform duration-150 ${open ? 'rotate-90' : ''}`} />
        <span className="font-medium">More details</span>
        {!open && <span className="truncate text-[11px]">{hint}</span>}
      </button>
      {open && <div className="space-y-3 pt-2">{children}</div>}
    </div>
  );
}

function Select({ label, value, options, names, onChange }: SelectProps) {
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      <select className="mt-1 w-full border border-border bg-surface px-2 py-1 text-xs" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt === '' ? '—' : (names?.[opt] ?? opt)}
          </option>
        ))}
      </select>
    </label>
  );
}

function ExpectedByRoleEditor({ value, onChange }: ExpectedEditorProps) {
  const [newRole, setNewRole] = useState('');
  const entries = Object.entries(value);

  const setValue = (role: string, text: string) => onChange({ ...value, [role]: text });
  const remove = (role: string) => {
    const next = { ...value };
    delete next[role];
    onChange(next);
  };
  const add = () => {
    const role = newRole.trim();
    if (!role || role in value) return;
    onChange({ ...value, [role]: '' });
    setNewRole('');
  };

  return (
    <div data-tour="roles">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Who sees what</span>
      <div className="mt-1 space-y-2">
        {entries.map(([role, text]) => (
          <div key={role} className="border border-border p-1.5">
            <div className="flex items-center justify-between">
              <code className="text-[11px]">{role}</code>
              <button onClick={() => remove(role)} className="text-muted-foreground hover:text-foreground" aria-label={`remove ${role}`}>
                <Trash2 size={13} />
              </button>
            </div>
            <textarea
              className="mt-1 w-full border border-border px-2 py-1 text-xs [field-sizing:content] max-h-[60vh] resize-y"
              rows={2}
              value={text}
              onChange={(e) => setValue(role, e.target.value)}
            />
          </div>
        ))}
        <div className="flex gap-1">
          <input
            className="w-full border border-border px-2 py-1 text-xs"
            placeholder="add role (e.g. customer-other)"
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
          />
          <button onClick={add} className="border border-border px-2 hover:bg-muted" aria-label="add role">
            <Plus size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

const DeleteButton = ({ onClick, label = 'Delete' }: { onClick: () => void; label?: string }) => (
  <button onClick={onClick} className="ml-auto flex shrink-0 items-center gap-1 border border-border px-2 py-1 text-xs hover:bg-muted">
    <Trash2 size={13} /> {label}
  </button>
);
const Heading = ({ children }: { children: string }) => <span className="bg-bar0 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-white">{children}</span>;

/** A section's or a group's box. */
function BoxInspector({ name }: { name: string }) {
  const content = useGraphStore((s) => s.content);
  const canvas = useGraphStore((s) => s.activeCanvas);
  const viewMode = useGraphStore((s) => s.viewMode);
  const { renameSection, deleteSection, renameGroup, selectSection } = useGraphStore.getState();
  const inGroup = name.includes('::');
  const { section, id: group } = inGroup ? splitId(name) : { section: name, id: '' };
  const entry = content?.manifest.sections.find((s) => s.id === section && (s.canvas ?? null) === canvas);
  const cards = content?.docs[sectionKey(canvas, section)]?.graph.nodes ?? [];
  const [text, setText] = useState(group);
  useEffect(() => setText(group), [group]);
  if (!entry) return null;

  if (inGroup) {
    const count = cards.filter((n) => n.feature === group).length;
    const apply = () => void renameGroup(section, group, text || group);
    return (
      <div className="space-y-3 p-3">
        <div className="flex items-center gap-2">
          <Heading>Group</Heading>
          <DeleteButton label="Dissolve" onClick={() => void renameGroup(section, group, null)} />
        </div>
        <label className="block">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Name</span>
          <input className="mt-1 w-full border border-border px-2 py-1 text-xs" value={text} onChange={(e) => setText(e.target.value)} onBlur={apply} onKeyDown={(e) => e.key === 'Enter' && apply()} />
        </label>
        <p className="text-xs text-muted-foreground">
          {count} {count === 1 ? 'card' : 'cards'} in {entry.title}. Dissolving the group keeps its cards.
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center gap-2">
        <Heading>Section</Heading>
        <DeleteButton onClick={() => void deleteSection(section)} />
      </div>
      <Field label="Title" value={entry.title} onChange={(v) => renameSection(section, v)} />
      <p className="text-xs text-muted-foreground">
        {cards.length} {cards.length === 1 ? 'card' : 'cards'}. File: <code className="break-all">{entry.graph}</code>
      </p>
      {viewMode === 'all' && (
        <button onClick={() => void selectSection(section)} className="border border-border px-2 py-1 text-xs hover:bg-muted">
          Open this section alone
        </button>
      )}
      <p className="text-xs text-muted-foreground">Deleting a section takes it and its cards off the canvas. Its file stays on disk until you delete it there.</p>
    </div>
  );
}

function LineInspector({ id }: { id: string }) {
  const edge = useGraphStore((s) => s.edges.find((e) => e.id === id));
  const { labelLine, deleteSelected } = useGraphStore.getState();
  if (!edge) return null;
  const made = id.startsWith('xdep-') || id.startsWith('xref::');
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center gap-2">
        <Heading>Line</Heading>
        {!made && <DeleteButton onClick={() => void deleteSelected()} />}
      </div>
      {made ? (
        <p className="text-xs text-muted-foreground">
          {id.startsWith('xref::') ? 'Drawn by a Link card. Change that card to change the line.' : 'Drawn because one flow produces a state that the other one requires. It changes when those two cards change.'}
        </p>
      ) : (
        <>
          <Field label="Label" value={typeof edge.label === 'string' ? edge.label : ''} placeholder="e.g. card declined" onChange={(v) => labelLine(id, v)} />
          {id.startsWith('link::') && <p className="text-xs text-muted-foreground">A line between two sections is only for reading the map. Tests don&apos;t use it.</p>}
        </>
      )}
    </div>
  );
}

/** Which section and group a card belongs to. */
function Belongs({ shown, node }: { shown: string; node: GraphNode }) {
  const content = useGraphStore((s) => s.content);
  const canvas = useGraphStore((s) => s.activeCanvas);
  const { moveTo } = useGraphStore.getState();
  if (!content) return null;
  const { section } = splitId(shown);
  const sections = sectionsOn(content.manifest, canvas).filter((s) => s.id !== LOOSE_SECTION);
  const loose = section === LOOSE_SECTION;
  const groups = groupsOf(content.docs[sectionKey(canvas, section)]?.graph);
  const style = 'mt-1 w-full border border-border bg-surface px-2 py-1 text-xs';
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="block min-w-0">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Section</span>
        <select className={style} value={loose ? '' : section} onChange={(e) => void moveTo(shown, e.target.value || null, undefined)}>
          <option value="">none</option>
          {sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      </label>
      {!loose && node.type !== 'reference' && (
        <label className="block min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Group</span>
          <select className={style} value={node.feature ?? ''} onChange={(e) => void moveTo(shown, section, e.target.value || undefined)}>
            <option value="">none</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

/** The card a Link points to, picked from lists. */
function LinkTarget({ target, onChange }: { target: { section: string; nodeId: string }; onChange: (t: { section: string; nodeId: string }) => void }) {
  const content = useGraphStore((s) => s.content);
  const canvas = useGraphStore((s) => s.activeCanvas);
  if (!content) return null;
  const sections = sectionsOn(content.manifest, canvas).filter((s) => s.id !== LOOSE_SECTION);
  const cards = content.docs[sectionKey(canvas, target.section)]?.graph.nodes.filter((n) => n.type !== 'comment' && n.type !== 'precondition') ?? [];
  return (
    <>
      <Select label="Points to section" value={target.section} options={['', ...new Set([...sections.map((s) => s.id), ...(target.section ? [target.section] : [])])]} names={Object.fromEntries(sections.map((s) => [s.id, s.title]))} onChange={(v) => onChange({ section: v, nodeId: '' })} />
      <Select label="Card" value={target.nodeId} options={['', ...new Set([...cards.map((n) => n.id), ...(target.nodeId ? [target.nodeId] : [])])]} names={Object.fromEntries(cards.map((n) => [n.id, `${NODE_TYPE_META[n.type].label}: ${nodeHeadline(n).slice(0, 60)}`]))} onChange={(v) => onChange({ ...target, nodeId: v })} />
    </>
  );
}

export function Inspector() {
  const selectedId = useGraphStore((s) => s.selectedId);
  const selectedLine = useGraphStore((s) => s.selectedLine);
  const node = useGraphStore((s) => {
    if (!s.selectedId || isBox(s.selectedId)) return undefined;
    const { section, id } = splitId(s.selectedId);
    return s.content?.docs[sectionKey(s.activeCanvas, section)]?.graph.nodes.find((n) => n.id === id);
  });
  const updateNode = useGraphStore((s) => s.updateNode);
  const deleteSelected = useGraphStore((s) => s.deleteSelected);

  if (selectedId && isBox(selectedId)) return <BoxInspector name={boxName(selectedId)} />;
  if (selectedLine) return <LineInspector id={selectedLine} />;
  if (!node || !selectedId) {
    return <div className="p-4 text-sm text-muted-foreground">Click a card, a box&apos;s name or a line to edit it.</div>;
  }

  const meta = NODE_TYPE_META[node.type];
  const set = (fn: (n: GraphNode) => GraphNode) => updateNode(selectedId, fn);

  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center gap-2">
        <span className="px-1.5 py-0.5 text-[11px] font-semibold uppercase text-white" style={{ backgroundColor: meta.accent }}>
          {meta.label}
        </span>
        <code className="text-xs text-muted-foreground">{node.id}</code>
        <DeleteButton onClick={() => void deleteSelected()} />
      </div>

      <LiveResults id={selectedId} />

      {node.review && (
        <div data-tour="review" className="border border-amber-500 bg-warn p-2 text-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-warn-text">Needs your review</div>
          <div className="mt-1 whitespace-pre-wrap">{node.review}</div>
          <button
            onClick={() => set((n) => ({ ...n, review: undefined }) as GraphNode)}
            className="mt-2 border border-amber-600 bg-surface px-2 py-1 text-xs font-medium hover:bg-warn-hover"
          >
            {HOSTED ? 'Mark reviewed' : 'Mark reviewed (then Save)'}
          </button>
        </div>
      )}

      {(node.type === 'workflow-start' || node.type === 'workflow-end') && (
        <>
          <Field label="Workflow title" value={node.workflowTitle} onChange={(v) => set((n) => (n.type === 'workflow-start' || n.type === 'workflow-end' ? { ...n, workflowTitle: v } : n))} />
          <Field label="Version" value={node.version} mono onChange={(v) => set((n) => (n.type === 'workflow-start' || n.type === 'workflow-end' ? { ...n, version: v } : n))} />
          {node.type === 'workflow-start' ? (
            <ListField label="Requires (states it needs)" value={node.requires} placeholder="filled-cart" onChange={(v) => set((n) => (n.type === 'workflow-start' ? { ...n, requires: v } : n))} />
          ) : (
            <ListField label="Produces (states it leaves)" value={node.produces} placeholder="placed-order" onChange={(v) => set((n) => (n.type === 'workflow-end' ? { ...n, produces: v } : n))} />
          )}
        </>
      )}

      {(node.type === 'action' || node.type === 'looper') && (
        <>
          <div data-tour="what">
            <Field label="What happens" value={node.action} multiline onChange={(v) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, action: v } : n))} />
          </div>
          <ExpectedByRoleEditor value={node.expectedByRole} onChange={(next) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, expectedByRole: next } : n))} />
        </>
      )}

      {node.type === 'reference' && (
        <>
          <Field label="Label" value={node.label ?? ''} onChange={(v) => set((n) => (n.type === 'reference' ? { ...n, label: v || undefined } : n))} />
          <LinkTarget target={node.target} onChange={(t) => set((n) => (n.type === 'reference' ? { ...n, target: { ...n.target, ...t } } : n))} />
        </>
      )}

      {node.type === 'comment' && (
        <>
          <Select label="Applies to" value={node.flavor} options={['global', 'feature', 'personal']} onChange={(v) => set((n) => (n.type === 'comment' ? { ...n, flavor: v as CommentFlavor } : n))} />
          <Field label="Text" value={node.text} multiline onChange={(v) => set((n) => (n.type === 'comment' ? { ...n, text: v } : n))} />
        </>
      )}

      {node.type === 'precondition' && (
        <Field label="Describes" value={node.describes} multiline onChange={(v) => set((n) => (n.type === 'precondition' ? { ...n, describes: v } : n))} />
      )}

      {node.type === 'credential' && (
        <>
          <Field label="Key (import name)" value={node.key} mono placeholder="restaurantOwner" onChange={(v) => set((n) => (n.type === 'credential' ? { ...n, key: v } : n))} />
          <Field label="Describes" value={node.describes ?? ''} multiline placeholder="who this provided identity is" onChange={(v) => set((n) => (n.type === 'credential' ? { ...n, describes: v || undefined } : n))} />
          <ListField label="Produces (states it stands for)" value={node.produces} placeholder="approved-restaurant" onChange={(v) => set((n) => (n.type === 'credential' ? { ...n, produces: v } : n))} />
        </>
      )}

      <More hint={node.type === 'action' || node.type === 'looper' ? 'section, status, tests, notes' : 'section, group'}>
        <Belongs shown={selectedId} node={node} />
        {(node.type === 'action' || node.type === 'looper') && (
          <>
            <Select label="Status" value={node.status} options={['draft', 'refined', 'coded']} onChange={(v) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, status: v as NodeStatus } : n))} />
            <Select label="Kind" value={node.kind ?? ''} options={['', 'golden', 'variant']} onChange={(v) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, kind: v ? (v as NodeKind) : undefined } : n))} />
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={node.negative ?? false} onChange={(e) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, negative: e.target.checked } : n))} />
              Negative test case
            </label>
            {node.type === 'looper' && (
              <Field label="Sheet ref" value={node.sheetRef} mono onChange={(v) => set((n) => (n.type === 'looper' ? { ...n, sheetRef: v } : n))} />
            )}
            <Field label="Spec ref" value={node.specRef ?? ''} mono placeholder="E2E-21-001" onChange={(v) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, specRef: v || undefined } : n))} />
            <Field label="Notes" value={node.notes ?? ''} multiline onChange={(v) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, notes: v || undefined } : n))} />
          </>
        )}
      </More>
    </div>
  );
}
