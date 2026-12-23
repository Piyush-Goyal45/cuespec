/**
 * The BATON — a tiny co-run handshake + failure bus for cross-device flows.
 *
 * Two programs that can't call each other (a Playwright web run + a Flutter mobile run) stay alive at
 * the same time and coordinate through this one in-memory HTTP server. Both sides poll it: it answers
 * "whose turn is it?" and carries the "run status" + a small "handoff" bag (the order number the web
 * phase produced, read by the mobile phase). Messages, not timeouts — a side that isn't up waits by
 * re-asking (loop-wait), never by sleeping a fixed time.
 *
 * Endpoints (all JSON):
 *   GET  /state                         -> { turn, status, failure, handoff }
 *   POST /pass    { to: 'web'|'mobile' } -> hand the turn to the other side
 *   POST /fail    { side, file, step, error } -> first caller wins; status='failed', records root cause
 *   POST /done                          -> status='done'
 *   POST /handoff { key, value }         -> merge into the shared handoff bag
 *   POST /step    { name, side, png? }   -> record a step. MOBILE sends no png and the engine's `onStep`
 *                                          hook grabs the device screen itself (adb); WEB sends its own
 *                                          base64 png (only Playwright can see the browser). Either way the
 *                                          shot is taken BEFORE we answer, so it matches the moment the
 *                                          caller was at. Tracing must never fail a run.
 *   POST /case        { name, side }     -> open a case (a test case); later steps attach to it. Opening a
 *                                          new one closes the previous. This is what makes "which test and
 *                                          which step failed" answerable — a flat step list cannot say.
 *   POST /case-result { ok, error }      -> the open case's verdict.
 *
 * Run standalone: `node baton.mjs --port 0 --turn web` (prints the chosen port as `BATON_PORT=<n>`).
 * The engine starts it; specs/dart read BATON_URL from env / --dart-define. web hits localhost, mobile
 * hits 10.0.2.2 (the emulator's alias for the host) — same server.
 */
import { createServer } from 'node:http';

function parseArgs(argv) {
  const out = { port: 0, turn: 'web' };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--port') out.port = Number(argv[i + 1]);
    if (argv[i] === '--turn') out.turn = argv[i + 1];
  }
  return out;
}

/** Build the baton server. Exported so the engine can start it in-process; also runnable standalone. */
export function createBaton({ turn = 'web', onStep = null } = {}) {
  const state = {
    turn, // 'web' | 'mobile' — whose move it is
    status: 'running', // 'running' | 'failed' | 'done'
    failure: null, // { side, file, step, error } — the FIRST side to fail (root cause)
    handoff: {}, // { orderNumber, ... } — values one phase produced for the other
  };
  const log = []; // ordered turn/pass/fail trail, handy for the merged report
  const steps = []; // ordered trace: { n, name, side, at, shot, case } — one screenshot per action
  const cases = []; // { name, side, ok, error, from, to } — the test cases the steps belong to
  const uiFindings = []; // layout defects routed OUT of the functional verdict (see ui_findings.dart)
  // The open case is PER SIDE: web and mobile run concurrently and interleave, so a single global "open
  // case" is ambiguous — the web spec's case-result would land on whatever the mobile side opened last.
  const openBySide = { web: null, mobile: null };

  const readBody = (req) =>
    new Promise((resolve) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        try {
          resolve(raw ? JSON.parse(raw) : {});
        } catch {
          resolve({});
        }
      });
    });

  const server = createServer(async (req, res) => {
    const send = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    const url = (req.url || '').split('?')[0];

    if (req.method === 'GET' && url === '/state') return send(200, state);

    if (req.method === 'POST') {
      const body = await readBody(req);
      if (url === '/pass') {
        if (body.to === 'web' || body.to === 'mobile') {
          state.turn = body.to;
          log.push({ t: 'pass', to: body.to });
        }
        return send(200, state);
      }
      if (url === '/fail') {
        // First failure wins — it is the root cause; the partner's later abort must not overwrite it.
        if (state.status === 'running') {
          state.status = 'failed';
          state.failure = { side: body.side, file: body.file, step: body.step, error: body.error };
          log.push({ t: 'fail', ...state.failure });
        }
        return send(200, state);
      }
      if (url === '/done') {
        if (state.status === 'running') state.status = 'done';
        log.push({ t: 'done' });
        return send(200, state);
      }
      if (url === '/handoff') {
        if (body.key) state.handoff[body.key] = body.value;
        log.push({ t: 'handoff', key: body.key });
        return send(200, state);
      }
      if (url === '/case') {
        const side = body.side === 'web' ? 'web' : 'mobile';
        const c = {
          name: String(body.name ?? 'case'),
          side,
          ok: null, // null = still running / never reported
          error: null,
          from: steps.length + 1,
          to: null,
        };
        cases.push(c);
        openBySide[side] = c;
        log.push({ t: 'case', side, name: c.name });
        return send(200, { ok: true });
      }
      if (url === '/case-result') {
        const side = body.side === 'web' ? 'web' : 'mobile';
        const c = openBySide[side];
        if (c) {
          c.ok = body.ok === true;
          c.error = body.error ? String(body.error) : null;
          c.to = steps.length;
          openBySide[side] = null; // closed — a later result on this side can't reopen it
        }
        return send(200, { ok: true });
      }
      if (url === '/step') {
        const side = body.side === 'web' ? 'web' : 'mobile';
        const oc = openBySide[side];
        const entry = {
          n: steps.length + 1,
          name: String(body.name ?? 'step'),
          side,
          at: new Date().toISOString(),
          shot: null,
          case: oc ? oc.name : null,
        };
        steps.push(entry);
        if (oc) oc.to = entry.n;
        // Capture synchronously so the PNG is the screen AS THE CALLER LEFT IT, then answer. A tracing
        // failure is swallowed — a screenshot must never turn a passing run red.
        if (onStep) {
          try {
            // WEB ships its own png (only Playwright can see the browser); MOBILE leaves it to the engine.
            entry.shot = await onStep(entry, typeof body.png === 'string' ? body.png : null);
          } catch (e) {
            entry.shotError = String(e?.message ?? e);
          }
        }
        return send(200, { ok: true, n: entry.n });
      }
      if (url === '/ui-findings') {
        // A run's layout defects: reported, evidenced (each tags the step → its screenshot), but NOT part
        // of the pass/fail verdict. One walkthrough, two verdicts.
        for (const f of Array.isArray(body.findings) ? body.findings : []) uiFindings.push(f);
        log.push({ t: 'ui-findings', count: uiFindings.length });
        return send(200, { ok: true, count: uiFindings.length });
      }
    }
    send(404, { error: 'not found' });
  });

  return {
    server,
    getState: () => state,
    getLog: () => log,
    getSteps: () => steps,
    getCases: () => cases,
    getUiFindings: () => uiFindings,
    listen: (port) =>
      new Promise((resolve) => {
        server.listen(port, '0.0.0.0', () => resolve(server.address().port));
      }),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

// Standalone entry — `node baton.mjs --port 0 --turn web`
if (import.meta.url === `file://${process.argv[1]}`) {
  const { port, turn } = parseArgs(process.argv.slice(2));
  const baton = createBaton({ turn });
  baton.listen(port).then((chosen) => {
    // eslint-disable-next-line no-console
    console.log(`BATON_PORT=${chosen}`);
  });
}
