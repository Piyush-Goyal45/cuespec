import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../config/types';

export async function registerHealthRoutes(app: FastifyInstance, config: ServerConfig): Promise<void> {
  app.get('/api/health', async () => ({
    status: 'ok',
    app: config.appName,
    dataDir: config.dataDir,
  }));
}
