/**
 * Web side of the BATON (see tools/orchestration/baton.mjs). The `.web.spec.ts` / `.web.golden.ts` files use
 * these to interleave with the mobile phase: wait for your turn, do your UI steps, hand off, wait again.
 *
 * `BATON_URL` is injected by the co-run engine (e.g. http://127.0.0.1:<port>). When it is UNSET the
 * whole module is a no-op — so a pure-web spec imports nothing new and runs
 * exactly as before. Messages, not timeouts: `waitForTurn` loop-waits (re-asks every POLL_MS) and
 * throws the moment the partner marks FAILED, so one red stops both sides fast; the deadline is only the
 * backstop for a hard crash that never POSTed.
 */
import type { Page, TestInfo } from '@playwright/test';

type Side = 'web' | 'mobile';
type Status = 'running' | 'failed' | 'done';
interface BatonState {
  turn: Side;
  status: Status;
  failure: { side: Side; file: string; step: string; error: string } | null;
  handoff: Record<string, unknown>;
}

const BASE = process.env.BATON_URL ?? '';
const POLL_MS = 400;
// 90s was too short for a REAL DEVICE. The phone half of a long application-form flow runs ~3.5 minutes
// (app boot, photo captures that genuinely upload, pickers, a multi-section form), so the web half hit
// the deadline mid-flow and the phone then "passed" to a partner that had already given up. The
// symptom is misleading - the phone reports PASS and the web reports "partner never passed - hard
// crash?" - which reads as a crash rather than a timeout. Raising this costs nothing in failure
// detection: waitForTurn throws the MOMENT the partner marks FAILED, so a genuine red still stops both
// sides immediately; the deadline only backstops a hard crash that never marks anything.
// 30 minutes. A LOOPER slice of six rows, each a complete form fill on a real handset, measured
// 13m19s — so anything tighter times the web half out while the phone is still working correctly and
// passing every row.
const DEADLINE_MS = Number(process.env.BATON_DEADLINE_MS ?? 1_800_000);

/** True only inside a co-run — lets a spec branch "cross-device vs standalone" without extra plumbing. */
export function batonEnabled(): boolean {
  return BASE.length > 0;
}

async function get(): Promise<BatonState> {
  const res = await fetch(`${BASE}/state`);
  return (await res.json()) as BatonState;
}
async function post(path: string, body: Record<string, unknown>): Promise<void> {
  await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Block until it's `side`'s turn. Throws immediately if the partner FAILED, or after the deadline. */
export async function waitForTurn(side: Side): Promise<void> {
  if (!batonEnabled()) return;
  const start = Date.now();
  for (;;) {
    const s = await get();
    if (s.status === 'failed') {
      const f = s.failure;
      throw new Error(`baton: partner FAILED — ${f?.side} ${f?.file} @ "${f?.step}": ${f?.error}`);
    }
    if (s.turn === side) return;
    if (Date.now() - start > DEADLINE_MS) {
      throw new Error(
        `baton: deadline waiting for turn=${side} (partner never passed — hard crash?)`
      );
    }
    await sleep(POLL_MS);
  }
}

/** Hand the turn to the other side. */
export async function passTo(side: Side): Promise<void> {
  if (batonEnabled()) await post('/pass', { to: side });
}

/** Publish a value the mobile phase will read (the order number, etc.). */
export async function putHandoff(key: string, value: unknown): Promise<void> {
  if (batonEnabled()) await post('/handoff', { key, value });
}

/** Read a value the mobile phase (or an earlier web step) published. */
export async function getHandoff<T = unknown>(key: string): Promise<T | undefined> {
  if (!batonEnabled()) return undefined;
  return (await get()).handoff[key] as T | undefined;
}

/**
 * Record a step + ship a screenshot of the BROWSER.
 *
 * The engine grabs the phone's screen itself (adb), but only Playwright can see the browser — so the web
 * half sends its own png (base64 over the baton). Awaited on purpose: the wait is what keeps the image and
 * the step aligned. Never throws — a tracing hiccup must not turn a passing run red.
 */
export async function step(page: Page, name: string): Promise<void> {
  if (!batonEnabled()) return;
  try {
    const png = await page.screenshot({ fullPage: false });
    await post('/step', { name, side: 'web', png: png.toString('base64') });
  } catch {
    // tracing is best-effort by design
  }
}

/** Open a test case; later steps attach to it. Opening a new one closes the previous. */
export async function openCase(name: string): Promise<void> {
  if (!batonEnabled()) return;
  try {
    await post('/case', { name, side: 'web' });
  } catch {
    /* best-effort */
  }
}

/** The open case's verdict. */
export async function caseResult(ok: boolean, error?: string): Promise<void> {
  if (!batonEnabled()) return;
  try {
    await post('/case-result', { ok, error: error ?? null, side: 'web' });
  } catch {
    /* best-effort */
  }
}

/** Mark this run FAILED (root cause = web). First caller wins. */
export async function markFailed(file: string, step: string, error: string): Promise<void> {
  if (batonEnabled()) await post('/fail', { side: 'web', file, step, error });
}

/** Signal the whole flow finished cleanly. */
export async function markDone(): Promise<void> {
  if (batonEnabled()) await post('/done', {});
}

/**
 * Register in a cross-device `.web.spec.ts` as `test.afterEach((_, info) => reportFailure(info))` so a
 * failed web assertion is POSTed to the baton (freeing the waiting mobile side immediately). No-op when
 * the test passed or the baton is off.
 */
export async function reportFailure(info: TestInfo): Promise<void> {
  if (!batonEnabled()) return;
  if (info.status !== info.expectedStatus) {
    const err = info.error?.message ?? info.errors[0]?.message ?? 'web assertion failed';
    await markFailed(info.file.split(/[\\/]/).pop() ?? info.file, info.title, err.split('\n')[0]);
  }
}
