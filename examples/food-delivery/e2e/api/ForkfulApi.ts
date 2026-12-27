/**
 * The low-level client for Forkful's own API: the SAME endpoint the website calls (POST /api/rpc, see
 * app/src/client/api.ts). API objects build on it; specs never call it directly.
 *
 * Rules for everything in api/ (e2e/AGENTS.md, "API-setup mode"):
 *   - only endpoints the website itself calls: no database access, no test-only back doors
 *   - each method says which screen action it replaces
 *   - a refusal is an error here: setup that the app refuses must stop the test loudly (it is BLOCKED, not red)
 */
import type { APIRequestContext } from '@playwright/test';

/** Forkful knows who is calling from a session id sent with each request (a real app uses a cookie or token). */
export type SessionId = string | null;

interface Refused {
  ok: false;
  banner?: string;
  fields?: Record<string, string>;
}
type Reply<T> = { ok: true; value: T } | Refused;

/** The app said no, in its own words (not: the server broke, or nobody answered). */
export class SetupRefused extends Error {}

export class ForkfulApi {
  constructor(
    private readonly request: APIRequestContext,
    readonly session: SessionId = null,
  ) {}

  /** The same client, acting as someone else. */
  as(session: SessionId): ForkfulApi {
    return new ForkfulApi(this.request, session);
  }

  async call<T>(name: string, args: object = {}): Promise<T> {
    const res = await this.request.post('/api/rpc', { data: { name, args, session: this.session } });
    if (!res.ok()) throw new Error(`API setup: ${name} answered HTTP ${res.status()}`);
    const reply = (await res.json()) as Reply<T>;
    if (!reply.ok) {
      const why = reply.banner ?? JSON.stringify(reply.fields ?? {});
      throw new SetupRefused(`API setup: the app refused ${name}: ${why}`);
    }
    return reply.value;
  }
}
