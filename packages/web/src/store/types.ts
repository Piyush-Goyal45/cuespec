import type { Direction } from '../flow/direction';
import type { OnConnect, OnConnectStart, OnEdgesChange, OnNodesChange } from '@xyflow/react';
import type { Graph, GraphNode, Link, Manifest, NodeType } from '@cuespec/schema';
import type { CanvasNode, PmEdge, XY } from '../flow/types';
import type { Flows } from '../lib/flowsFile';

/** One section's flow in memory. `graph === saved` means: nothing unsaved. */
export interface Doc {
  canvas: string | null;
  id: string;
  graph: Graph;
  /** As it is in the file; null = a new section. */
  saved: Graph | null;
  /** Fingerprint of the file it was read from. A save sends it along, so nothing newer is overwritten. */
  revision: string | null;
}

/** Everything a person can edit. Undo puts an older one of these back. */
export interface Content {
  manifest: Manifest;
  /** By `sectionKey`. */
  docs: Record<string, Doc>;
  /** Lines between sections. */
  links: Link[];
}

export interface Place {
  x: number;
  y: number;
  width?: number;
  height?: number;
  /** The box it is in; x and y count from there. */
  parent?: string;
  /** x and y count from the map's own corner (a card that is new, or just moved to another box). */
  absolute?: boolean;
}
export type Places = Record<string, Place>;

/** One step of Undo: the flows, what was where, and where the person was looking. */
export interface Step {
  content: Content;
  places: Places;
  look: { viewMode: 'single' | 'all'; activeId: string | null; activeCanvas: string | null };
}

export type AddKind = NodeType | 'group' | 'section';

/** What a save could not write, because the file changed meanwhile. */
export interface Conflict {
  what: 'section' | 'list' | 'links';
  canvas: string | null;
  id: string;
  message: string;
}

export interface GraphStore {
  content: Content | null;
  savedManifest: Manifest | null;
  manifestRevision: string | null;
  savedLinks: Link[];
  linksRevision: string | null;
  /** Places a person chose (all-layout.json). */
  places: Places;

  activeId: string | null;
  /** The active canvas id (from `manifest.canvases`); null for a single-canvas manifest. */
  activeCanvas: string | null;
  /** 'single' = one section (left-rail pick); 'all' = every section on the active canvas. Both can be edited. */
  viewMode: 'single' | 'all';
  /** false = leave out the cards someone asked to hide. */
  showDetail: boolean;
  /** Which way the map runs. */
  direction: Direction;

  // ---- on the screen ----
  nodes: CanvasNode[];
  edges: PmEdge[];
  /** comment + precondition nodes, in the side panel. */
  notes: GraphNode[];
  centerX: Record<string, number>;
  hiddenCount: number;
  versionErrors: string[];
  /** A card, a note or a box ("group__…"). */
  selectedId: string | null;
  selectedLine: string | null;
  /** Bring this card into view (just added or moved). */
  focusId: string | null;

  past: Step[];
  future: Step[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  /** A short remark about what just happened. */
  notice: string | null;
  conflict: Conflict | null;

  /** Forget what is on the screen and in memory, before other flows are opened. */
  reset: () => void;
  init: () => Promise<void>;
  selectSection: (id: string) => Promise<void>;
  selectCanvas: (id: string) => Promise<void>;
  setViewMode: (mode: 'single' | 'all') => Promise<void>;
  setShowDetail: (v: boolean) => Promise<void>;
  /** Website only. `byTutorial`: for as long as a tutorial needs it; null gives the choice back to the visitor. */
  setDirection: (d: Direction | null, byTutorial?: boolean) => Promise<void>;
  onNodesChange: OnNodesChange<CanvasNode>;
  onEdgesChange: OnEdgesChange<PmEdge>;
  onConnectStart: OnConnectStart;
  onConnect: OnConnect;
  dragStarted: () => void;
  /** Cards or boxes were dropped: keep the place, and put a card into the box it was dropped on. */
  dropped: (ids: string[]) => Promise<void>;
  select: (id: string | null) => void;
  updateNode: (id: string, updater: (node: GraphNode) => GraphNode) => void;
  labelLine: (id: string, label: string) => void;
  /** `at` = the middle of what the person sees, for a card that goes nowhere in particular. */
  add: (kind: AddKind, at: XY) => Promise<void>;
  /** A note has no place on the map. Gives back its name on the canvas. */
  addNote: (kind: 'comment' | 'precondition', section: string | null) => Promise<string | null>;
  moveTo: (id: string, section: string | null, group: string | undefined) => Promise<void>;
  removeItems: (cards: string[], lines: string[]) => Promise<void>;
  deleteSelected: () => Promise<void>;
  renameSection: (id: string, title: string) => void;
  deleteSection: (id: string) => Promise<void>;
  renameGroup: (section: string, group: string, name: string | null) => Promise<void>;
  /** Uploaded flows come in beside what is there, not saved yet. */
  addFlows: (flows: Flows, from: string) => Promise<void>;
  relayout: () => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  /** Save everything unsaved. `overwrite`: also where a file changed meanwhile. `quiet`: by itself, so the remark on the screen stays. */
  save: (overwrite?: boolean, quiet?: boolean) => Promise<void>;
  /** Drop my version of what is in `conflict` and show the file. */
  takeTheirs: () => Promise<void>;
  dismissNotice: () => void;
}

