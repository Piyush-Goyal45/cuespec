/** From the events of a run (live-file.mjs writes them) to how every test stands. No files here, so a web page can use it too. */
export function runOf(events, isAlive) {
  const first = events.find((e) => e.e === 'begin');
  if (!first) return null;
  const tests = Object.fromEntries(first.tests.map((id) => [id, { s: 'waiting' }]));
  let endedAt = null;
  for (const e of events) {
    if (e.run !== first.run) continue; // a run that was already going when this one started
    if (e.e === 'start') tests[e.id] = { s: 'running', at: e.at };
    // the same id can run in two Playwright projects: a failure stays
    else if (e.e === 'end' && !(tests[e.id]?.s === 'failed' && !tests[e.id].known)) tests[e.id] = { s: e.status, ms: e.ms, ...(e.error ? { error: e.error } : {}), ...(e.known ? { known: true } : {}) };
    else if (e.e === 'blocked') tests[e.id] = { s: 'blocked', cause: e.cause };
    else if (e.e === 'done') endedAt = e.at;
  }
  // stopped by hand, or the computer went to sleep: nothing is running any more, whatever the last line says
  const stopped = endedAt === null && !isAlive(first.pid);
  if (stopped) for (const [id, t] of Object.entries(tests)) if (t.s === 'running') tests[id] = { s: 'waiting' };
  return { id: first.run, by: first.by, startedAt: first.at, endedAt: stopped ? events.at(-1).at : endedAt, stopped, tests };
}
