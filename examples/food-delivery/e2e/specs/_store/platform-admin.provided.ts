/**
 * PROVIDED login — the platform admin (flow: web/accounts, credential "Platform admin (provided)").
 * There is no sign-up for it: the environment creates it. The password comes from an environment variable, never
 * from a file in the repo (playwright.config.ts sets the local demo site's documented default).
 */
import type { Login } from '../../helpers/types';

export function getPlatformAdmin(): Login {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD for this target.');
  return { email, password, firstName: 'Forkful' };
}
