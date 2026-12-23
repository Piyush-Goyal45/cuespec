import { useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import type { CommentFlavor, GraphNode, NodeKind, NodeStatus } from '@cuespec/schema';
import { useGraphStore } from '../store/graphStore';
import { NODE_TYPE_META } from '../lib/nodeMeta';
import { isPmNode } from '../flow/types';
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

function Select({ label, value, options, onChange }: SelectProps) {
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      <select className="mt-1 w-full border border-border bg-white px-2 py-1 text-xs" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt === '' ? '—' : opt}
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
    <div>
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Expected by role</span>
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

export function Inspector() {
  const selectedId = useGraphStore((s) => s.selectedId);
  const node = useGraphStore((s) => {
    const found = s.nodes.find((n) => n.id === selectedId);
    return found && isPmNode(found) ? found.data.node : undefined;
  });
  const updateNode = useGraphStore((s) => s.updateNode);
  const deleteSelected = useGraphStore((s) => s.deleteSelected);

  if (!node) {
    return <div className="p-4 text-sm text-muted-foreground">Select a node to edit it.</div>;
  }

  const meta = NODE_TYPE_META[node.type];
  const set = (fn: (n: GraphNode) => GraphNode) => updateNode(node.id, fn);

  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center gap-2">
        <span className="px-1.5 py-0.5 text-[11px] font-semibold uppercase text-white" style={{ backgroundColor: meta.accent }}>
          {meta.label}
        </span>
        <code className="text-xs text-muted-foreground">{node.id}</code>
        <button onClick={deleteSelected} className="ml-auto flex items-center gap-1 border border-border px-2 py-1 text-xs hover:bg-muted">
          <Trash2 size={13} /> Delete
        </button>
      </div>

      {node.review && (
        <div className="border border-amber-500 bg-amber-50 p-2 text-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">Needs your review</div>
          <div className="mt-1 whitespace-pre-wrap">{node.review}</div>
          <button
            onClick={() => set((n) => ({ ...n, review: undefined }) as GraphNode)}
            className="mt-2 border border-amber-600 bg-white px-2 py-1 text-xs font-medium hover:bg-amber-100"
          >
            Mark reviewed (then Save)
          </button>
        </div>
      )}

      {node.type !== 'reference' && node.type !== 'credential' && (
        <Field
          label="Feature (box)"
          value={node.feature ?? ''}
          mono
          placeholder="e.g. checkout"
          onChange={(v) => set((n) => ({ ...n, feature: v || undefined }) as GraphNode)}
        />
      )}

      {(node.type === 'workflow-start' || node.type === 'workflow-end') && (
        <>
          <Field label="Workflow title" value={node.workflowTitle} onChange={(v) => set((n) => (n.type === 'workflow-start' || n.type === 'workflow-end' ? { ...n, workflowTitle: v } : n))} />
          <Field label="Version" value={node.version} mono onChange={(v) => set((n) => (n.type === 'workflow-start' || n.type === 'workflow-end' ? { ...n, version: v } : n))} />
        </>
      )}

      {(node.type === 'action' || node.type === 'looper') && (
        <>
          <Field label="Action" value={node.action} multiline onChange={(v) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, action: v } : n))} />
          <Select label="Status" value={node.status} options={['draft', 'refined', 'coded']} onChange={(v) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, status: v as NodeStatus } : n))} />
          <Select label="Kind" value={node.kind ?? ''} options={['', 'golden', 'variant']} onChange={(v) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, kind: v ? (v as NodeKind) : undefined } : n))} />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={node.negative ?? false} onChange={(e) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, negative: e.target.checked } : n))} />
            Negative test case
          </label>
          {node.type === 'looper' && (
            <Field label="Sheet ref" value={node.sheetRef} mono onChange={(v) => set((n) => (n.type === 'looper' ? { ...n, sheetRef: v } : n))} />
          )}
          <Field label="Spec ref" value={node.specRef ?? ''} mono placeholder="flows/x.flow.ts#step" onChange={(v) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, specRef: v || undefined } : n))} />
          <Field label="Notes" value={node.notes ?? ''} multiline onChange={(v) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, notes: v || undefined } : n))} />
          <ExpectedByRoleEditor value={node.expectedByRole} onChange={(next) => set((n) => (n.type === 'action' || n.type === 'looper' ? { ...n, expectedByRole: next } : n))} />
        </>
      )}

      {node.type === 'reference' && (
        <>
          <Field label="Label" value={node.label ?? ''} onChange={(v) => set((n) => (n.type === 'reference' ? { ...n, label: v || undefined } : n))} />
          <Field label="Target section" value={node.target.section} mono onChange={(v) => set((n) => (n.type === 'reference' ? { ...n, target: { ...n.target, section: v } } : n))} />
          <Field label="Target node id" value={node.target.nodeId} mono onChange={(v) => set((n) => (n.type === 'reference' ? { ...n, target: { ...n.target, nodeId: v } } : n))} />
        </>
      )}

      {node.type === 'comment' && (
        <>
          <Select label="Flavor" value={node.flavor} options={['global', 'feature', 'personal']} onChange={(v) => set((n) => (n.type === 'comment' ? { ...n, flavor: v as CommentFlavor } : n))} />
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
          <Field
            label="Produces (comma-separated handles)"
            value={(node.produces ?? []).join(', ')}
            mono
            placeholder="approved-restaurant"
            onChange={(v) => set((n) => (n.type === 'credential' ? { ...n, produces: v.split(',').map((s) => s.trim()).filter(Boolean) } : n))}
          />
        </>
      )}
    </div>
  );
}
