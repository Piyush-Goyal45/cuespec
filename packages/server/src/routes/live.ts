import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../config/types';
import { readLive } from '../../../../tools/run/live-file.mjs';

/** What the tests are doing right now. The canvas asks again and again; 204 = nothing new since `seen`. */
export async function registerLiveRoutes(app: FastifyInstance, config: ServerConfig): Promise<void> {
  app.get<{ Querystring: { seen?: string } }>('/api/live', { logLevel: 'warn' }, async (request, reply) => {
    const news = readLive(config.dataDir, request.query.seen);
    return news ?? reply.code(204).send();
  });
}
