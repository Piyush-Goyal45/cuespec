import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import type { ServerConfig } from './config/types';
import { loggerOptions } from './logger';
import { registerRoutes } from './routes/index';
import { DataError } from './data/repository';

const LOCAL_NAMES = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const isLocal = (host: string) => ['127.0.0.1', 'localhost', '::1'].includes(host);

/** Builds the Fastify app: API routes + (optionally) the built web UI with SPA fallback. */
export async function buildServer(config: ServerConfig) {
  const app = Fastify({ logger: loggerOptions(config.logLevel) });

  // The canvas can WRITE your flow files, so only its own page may use it. There are deliberately no CORS headers:
  // browsers then refuse every other site. The name check stops a site that points its own domain at this computer.
  app.addHook('onRequest', async (request, reply) => {
    if (isLocal(config.host) && !LOCAL_NAMES.test(request.headers.host ?? ''))
      return reply.code(403).send({ error: 'Forbidden', message: 'The canvas only answers on this computer', statusCode: 403 });
  });
  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    const statusCode = error instanceof DataError ? error.statusCode : (error.statusCode ?? 500);
    if (statusCode >= 500) request.log.error(error);
    reply.code(statusCode).send({ error: error.name, message: error.message, statusCode });
  });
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
