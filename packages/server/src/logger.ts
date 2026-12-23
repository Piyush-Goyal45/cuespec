import type { ServerConfig } from './config/types';

/** Pino options handed to Fastify — pretty in the terminal, structured underneath. */
export function loggerOptions(level: ServerConfig['logLevel']) {
  return {
    level,
    transport: {
      target: 'pino-pretty',
      options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
    },
  };
}
