import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../config/types';
import { registerHealthRoutes } from './health';
import { registerSectionRoutes } from './sections';
import { registerVersionRoutes } from './versions';

export async function registerRoutes(app: FastifyInstance, config: ServerConfig): Promise<void> {
  await registerHealthRoutes(app, config);
  await registerSectionRoutes(app, config);
  await registerVersionRoutes(app, config);
}
