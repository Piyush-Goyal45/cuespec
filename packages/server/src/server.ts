import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import type { ServerConfig } from './config/types';
import { loggerOptions } from './logger';
import { registerRoutes } from './routes/index';

/** Builds the Fastify app: API routes + (optionally) the built web UI with SPA fallback. */
export async function buildServer(config: ServerConfig) {
  const app = Fastify({ logger: loggerOptions(config.logLevel) });

  await app.register(cors, { origin: true });
  await registerRoutes(app, config);

  if (config.webDir) {
    await app.register(fastifyStatic, { root: config.webDir, prefix: '/' });
    app.setNotFoundHandler((request, reply) => {
      if (request.raw.url?.startsWith('/api')) {
        reply.code(404).send({ error: 'NotFound', message: 'Unknown API route', statusCode: 404 });
        return;
      }
      reply.sendFile('index.html');
    });
  }

  return app;
}
