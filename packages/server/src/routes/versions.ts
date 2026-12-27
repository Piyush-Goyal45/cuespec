import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../config/types';
import { listVersions, readVersion } from '../data/versions';

/** Reading older versions for the canvas's Compare view. Nothing here writes. */
export async function registerVersionRoutes(app: FastifyInstance, config: ServerConfig): Promise<void> {
  app.get('/api/versions', async () => listVersions(config.dataDir));
  // no `ref` = the files on disk
  app.get<{ Querystring: { ref?: string } }>('/api/versions/flows', async (request) => readVersion(config.dataDir, request.query.ref || null));
}
