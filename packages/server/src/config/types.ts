import type { z } from 'zod';
import type { envSchema } from './env';

export type Env = z.infer<typeof envSchema>;

export interface ServerConfig {
  host: string;
  port: number;
  logLevel: Env['CUESPEC_LOG_LEVEL'];
  appName: string;
  /** Absolute path to the project's data dir (manifest.json + sections/). */
  dataDir: string;
  /** Absolute path to built web assets, or null when Vite serves the UI in dev. */
  webDir: string | null;
}
