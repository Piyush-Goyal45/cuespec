import { z } from 'zod';

/**
 * Single source of env config (backend-contract rule: never read process.env elsewhere).
 * CLI flags layer on top of these in cli.ts.
 */
export const envSchema = z.object({
  CUESPEC_HOST: z.string().default('127.0.0.1'),
  CUESPEC_PORT: z.coerce.number().int().positive().default(7790),
  CUESPEC_LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CUESPEC_APP_NAME: z.string().default('CueSpec Canvas'),
});

export function loadEnv(source: NodeJS.ProcessEnv = process.env) {
  return envSchema.parse(source);
}
