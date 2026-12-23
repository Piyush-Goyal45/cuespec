/**
 * THE SCHEDULER — starts each task the moment its own gates pass. No waves, no waiting for unrelated tests.
 * Pure: `start` is handed in, so tools/run/selftest.mjs can drive it without a browser.
 *
 * @param plan     from buildPlan()
 * @param workers  how many tests may run at the same time
 * @param start    (task, slots, onResult) => Promise. Runs a task with up to `slots` tests at once and calls
 *                 onResult(key, 'passed' | 'failed' | 'skipped' | 'blocked') as EACH test ends, so children never wait
 *                 for the rest of the file. 'blocked' = an earlier step of its own file failed, so it never ran.
 * @param on       { started(task, slots), blocked(task, by), circular(task) }
 * @returns Map(key -> 'passed' | 'failed' | 'skipped' | 'blocked')
 */
export async function schedule({ plan, workers, start, on = {} }) {
  const state = new Map();
  const waiting = new Set(plan.tasks);
  const running = new Map(); // task -> slots
  const instances = new Map(); // key -> results still to come (a test may run in several Playwright projects)
  for (const t of plan.tasks) for (const x of t.tests) instances.set(x.key, (instances.get(x.key) ?? 0) + 1);
  const worst = { failed: 3, blocked: 2, passed: 1, skipped: 0 };
  const partial = new Map();
  const released = new Set();
  const left = new Map(); // running task -> tests that haven't reported yet
  // A result can arrive before the loop goes to sleep, so remember it instead of losing the wake-up call.
  let news = false;
  let resume = null;
  const wake = () => {
    news = true;
    resume?.();
  };

  const settle = (key, status) => {
    const prev = partial.get(key);
    partial.set(key, prev && worst[prev] > worst[status] ? prev : status);
    const left = (instances.get(key) ?? 1) - 1;
    instances.set(key, left);
    // one failed instance is enough to fail the gate; a pass needs all of them
    if (left <= 0 || status === 'failed') state.set(key, partial.get(key));
  };

  // A process with 3 workers and 1 test left uses one: hand the others out now, don't wait for it to close.
  const free = () => workers - [...running].reduce((sum, [t, slots]) => sum + Math.min(slots, left.get(t)), 0);

  for (;;) {
    // blocked first: a task whose gate failed never takes a slot. Blocking can block more, so repeat until quiet.
    for (let again = true; again; ) {
      again = false;
      for (const t of waiting) {
        const r = plan.readiness(t, state);
        if (r.s !== 'fail') continue;
        waiting.delete(t);
        for (const x of t.tests) settle(x.key, 'blocked');
        on.blocked?.(t, r.by);
        again = true;
      }
    }

    const ready = [...waiting].filter((t) => released.has(t) || ['pass', 'open'].includes(plan.readiness(t, state).s));
    const normal = ready.filter((t) => !t.serial).sort((a, b) => b.priority - a.priority || a.n - b.n);
    const alone = [...running.keys()].some((t) => t.serial);
    const starts = [];
    if (!alone) {
      const picked = normal.slice(0, Math.max(0, free()));
      if (picked.length) {
        const slots = new Map(picked.map((t) => [t, 1]));
        // spare workers go to files whose tests are independent of each other
        for (let spare = free() - picked.length, moved = true; spare > 0 && moved; ) {
          moved = false;
          for (const t of picked) {
            if (spare > 0 && !t.ordered && slots.get(t) < t.tests.length) {
              slots.set(t, slots.get(t) + 1);
              spare -= 1;
              moved = true;
            }
          }
        }
        starts.push(...slots);
      } else if (!normal.length && !running.size) {
        const solo = ready.find((t) => t.serial);
        if (solo) starts.push([solo, 1]);
      }
    }
    for (const [t, slots] of starts) {
      waiting.delete(t);
      running.set(t, slots);
      left.set(t, t.tests.length);
      on.started?.(t, slots);
      const seen = new Map();
      const expected = (key) => t.tests.filter((x) => x.key === key).length;
      start(t, slots, (key, status) => {
        const n = (seen.get(key) ?? 0) + 1;
        if (n > expected(key)) {
          // a retry of an ordered file runs earlier steps again: only bad news changes anything
          if (status === 'failed') state.set(key, 'failed');
        } else {
          seen.set(key, n);
          left.set(t, left.get(t) - 1);
          settle(key, status);
        }
        wake();
      })
        .catch(() => {})
        .then(() => {
          // a test that never reported (the process died, a file didn't load) didn't pass
          for (const x of t.tests) {
            const n = seen.get(x.key) ?? 0;
            if (n > 0) seen.set(x.key, n - 1);
            else settle(x.key, 'failed');
          }
          running.delete(t);
          wake();
        });
    }

    if (!running.size) {
      if (!waiting.size) return state;
      if (!starts.length) {
        // Nothing runs and nothing may start. The plan untangles loops beforehand, so this shouldn't happen; if it does,
        // let ONE task through rather than hang, and keep every other gate.
        const [first] = [...waiting].sort((a, b) => b.priority - a.priority || a.n - b.n);
        on.circular?.(first);
        released.add(first);
        continue;
      }
    }
    if (!news) await new Promise((r) => (resume = r));
    news = false;
    resume = null;
  }
}
