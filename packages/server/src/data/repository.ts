import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseManifest, parseGraph } from '@cuespec/schema';
import type { Graph, Manifest, ManifestSection } from '@cuespec/schema';

/** Reads + validates the data dir's manifest.json. */
export async function readManifest(dataDir: string): Promise<Manifest> {
  const raw = await readFile(join(dataDir, 'manifest.json'), 'utf8');
  return parseManifest(JSON.parse(raw));
}

function findSection(manifest: Manifest, id: string): ManifestSection | undefined {
  return manifest.sections.find((section) => section.id === id);
}

/** Reads + validates one section's graph.json. Returns null for an unknown section. */
export async function readGraph(dataDir: string, sectionId: string): Promise<Graph | null> {
  const manifest = await readManifest(dataDir);
  const section = findSection(manifest, sectionId);
  if (!section) return null;
  const raw = await readFile(join(dataDir, section.graph), 'utf8');
  return parseGraph(JSON.parse(raw));
}

/** Validates + writes a section's graph.json back to the working tree (pretty-printed). */
export async function writeGraph(dataDir: string, sectionId: string, graph: Graph): Promise<void> {
  const manifest = await readManifest(dataDir);
  const section = findSection(manifest, sectionId);
  if (!section) throw new Error(`Unknown section "${sectionId}"`);
  const file = join(dataDir, section.graph);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(graph, null, 2)}\n`, 'utf8');
}

/** Hand-curated positions/sizes for the all-sections view (section id / node id -> box rect). */
export interface AllLayout {
  positions: Record<string, { x: number; y: number; width?: number; height?: number }>;
}

/** Reads the all-sections custom layout; missing/invalid file is treated as "no overrides". */
export async function readAllLayout(dataDir: string): Promise<AllLayout> {
  try {
    const raw = await readFile(join(dataDir, 'all-layout.json'), 'utf8');
    const parsed = JSON.parse(raw) as { positions?: AllLayout['positions'] };
    return { positions: parsed?.positions ?? {} };
  } catch {
    return { positions: {} };
  }
}

/** Writes the all-sections custom layout to the data dir (pretty-printed). */
export async function writeAllLayout(dataDir: string, layout: AllLayout): Promise<void> {
  const file = join(dataDir, 'all-layout.json');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(layout, null, 2)}\n`, 'utf8');
}
