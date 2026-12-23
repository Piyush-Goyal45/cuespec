import type { FastifyInstance } from 'fastify';
import { graphSchema } from '@cuespec/schema';
import type { ServerConfig } from '../config/types';
import type { SectionParams } from '../types';
import { readManifest, readGraph, writeGraph, readAllLayout, writeAllLayout } from '../data/repository';

export async function registerSectionRoutes(app: FastifyInstance, config: ServerConfig): Promise<void> {
  // nodeCount and reviewCount are computed live from each graph (node total, `review` flags), so the section
  // list stays true after edits and after the reviewer clears flags — never stored in manifest.json.
  app.get('/api/sections', async () => {
    const manifest = await readManifest(config.dataDir);
    const sections = await Promise.all(
      manifest.sections.map(async (section) => {
        const graph = await readGraph(config.dataDir, section.id);
        const reviewCount = graph ? graph.nodes.filter((n) => n.review).length : 0;
        const nodeCount = graph ? graph.nodes.length : 0;
        return { ...section, nodeCount, reviewCount };
      })
    );
    return { ...manifest, sections };
  });

  app.get<{ Params: SectionParams }>('/api/sections/:id/graph', async (request, reply) => {
    const graph = await readGraph(config.dataDir, request.params.id);
    if (!graph) {
      reply.code(404);
      return { error: 'NotFound', message: `Unknown section "${request.params.id}"`, statusCode: 404 };
    }
    return graph;
  });

  app.put<{ Params: SectionParams }>('/api/sections/:id/graph', async (request, reply) => {
    const parsed = graphSchema.safeParse(request.body);
    if (!parsed.success) {
      reply.code(400);
      return { error: 'ValidationError', message: parsed.error.message, statusCode: 400 };
    }
    if (parsed.data.id !== request.params.id) {
      reply.code(400);
      return { error: 'ValidationError', message: 'graph.id must match the section id in the URL', statusCode: 400 };
    }
    await writeGraph(config.dataDir, request.params.id, parsed.data);
    request.log.info({ section: request.params.id }, 'graph.saved');
    return parsed.data;
  });

  // Hand-curated all-sections layout (positions + sizes the user dragged the section boxes to).
  app.get('/api/all-layout', async () => readAllLayout(config.dataDir));

  app.put('/api/all-layout', async (request) => {
    const body = request.body as { positions?: Record<string, unknown> } | null;
    const raw = body?.positions ?? {};
    const positions: Record<string, { x: number; y: number; width?: number; height?: number }> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (!value || typeof value !== 'object') continue;
      const o = value as { x?: unknown; y?: unknown; width?: unknown; height?: unknown };
      if (typeof o.x !== 'number' || typeof o.y !== 'number') continue;
      positions[key] = {
        x: o.x,
        y: o.y,
        ...(typeof o.width === 'number' ? { width: o.width } : {}),
        ...(typeof o.height === 'number' ? { height: o.height } : {}),
      };
    }
    await writeAllLayout(config.dataDir, { positions });
    request.log.info({ count: Object.keys(positions).length }, 'all-layout.saved');
    return { positions };
  });
}
