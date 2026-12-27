import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../config/types';
import type { SectionParams, SectionQuery } from '../types';
import { DataError, readGraph, readLinks, readSection, readStoredManifest, writeGraph, writeLinks, writeManifest, readAllLayout, writeAllLayout } from '../data/repository';
import type { AllLayout } from '../data/repository';

/** Header with the fingerprint of the file a flow was read from. A save sends it back as `if-match`. */
const REVISION = 'x-cuespec-revision';

export async function registerSectionRoutes(app: FastifyInstance, config: ServerConfig): Promise<void> {
  // nodeCount and reviewCount are computed live from each graph (node total, `review` flags), so the section
  // list stays true after edits and after the reviewer clears flags — never stored in manifest.json.
  app.get('/api/sections', async (request, reply) => {
    const { manifest, revision } = await readStoredManifest(config.dataDir);
    reply.header(REVISION, revision);
    const sections = await Promise.all(
      manifest.sections.map(async (section) => {
        try {
          const { graph } = await readGraph(config.dataDir, section);
          return { ...section, nodeCount: graph.nodes.length, reviewCount: graph.nodes.filter((n) => n.review).length };
        } catch (error: unknown) {
          // one broken file must not blank the other sections
          if (!(error instanceof DataError)) throw error;
          request.log.warn({ section: section.id }, error.message);
          return { ...section, nodeCount: 0, reviewCount: 0, problem: error.message };
        }
      }),
    );
    return { ...manifest, sections };
  });

  app.get<{ Params: SectionParams; Querystring: SectionQuery }>('/api/sections/:id/graph', async (request, reply) => {
    const { graph, revision } = await readSection(config.dataDir, request.params.id, request.query.canvas);
    reply.header(REVISION, revision);
    return graph;
  });

  app.put<{ Params: SectionParams; Querystring: SectionQuery }>('/api/sections/:id/graph', async (request, reply) => {
    const { graph, revision } = await writeGraph(config.dataDir, request.params.id, request.query.canvas, request.body, request.headers['if-match']);
    request.log.info({ section: request.params.id }, 'graph.saved');
    reply.header(REVISION, revision);
    return graph;
  });

  // The list of sections: adding, renaming and removing them on the canvas.
  app.put<{ Body: { manifest?: unknown; created?: string[] } | null }>('/api/sections', async (request, reply) => {
    const { manifest, revision } = await writeManifest(config.dataDir, request.body?.manifest, request.body?.created ?? [], request.headers['if-match']);
    request.log.info({ sections: manifest.sections.length }, 'manifest.saved');
    reply.header(REVISION, revision);
    return manifest;
  });

  // Lines between cards of different sections.
  app.get('/api/links', async (_request, reply) => {
    const { links, revision } = await readLinks(config.dataDir);
    if (revision) reply.header(REVISION, revision);
    return { links };
  });
  app.put('/api/links', async (request, reply) => {
    const { links, revision } = await writeLinks(config.dataDir, request.body, request.headers['if-match']);
    reply.header(REVISION, revision);
    return { links };
  });

  // Hand-curated all-sections layout (positions + sizes the user dragged the section boxes to).
  app.get('/api/all-layout', async () => readAllLayout(config.dataDir));

  app.put('/api/all-layout', async (request) => {
    const body = request.body as { positions?: Record<string, unknown> } | null;
    const raw = body?.positions ?? {};
    const positions: AllLayout['positions'] = {};
    for (const [key, value] of Object.entries(raw)) {
      if (!value || typeof value !== 'object') continue;
      const o = value as { x?: unknown; y?: unknown; width?: unknown; height?: unknown; parent?: unknown };
      if (typeof o.x !== 'number' || typeof o.y !== 'number') continue;
      positions[key] = {
        x: o.x,
        y: o.y,
        ...(typeof o.width === 'number' ? { width: o.width } : {}),
        ...(typeof o.height === 'number' ? { height: o.height } : {}),
        ...(typeof o.parent === 'string' ? { parent: o.parent } : {}),
      };
    }
    await writeAllLayout(config.dataDir, { positions });
    request.log.info({ count: Object.keys(positions).length }, 'all-layout.saved');
    return { positions };
  });
}
