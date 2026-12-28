/**
 * WAS THIS RUN SLOWER THAN USUAL, AND WHERE? One timing means little: the same tests on the same laptop have taken 34
 * and 87 seconds with nothing changed in them. So the runner compares every test that passed with its own usual time
 * from the run ledger. Many tests slower = the computer or the app's server. A few = look at those.
 *
 * Only like is compared with like: same machine, same number of workers, same setup mode, same target. A test needs
 * three earlier passes before it has a "usual"; until then this says nothing. Pure, so selftest.mjs can drive it.
 */
const EARLIER = 3; // passes a test needs before it has a usual time
const RECENT = 10; // only the latest passes count, so "usual" follows the suite as it grows
const ENOUGH = 5; // tests with a usual time needed before the whole run can be judged
const SLOWER = 1.5; // this much slower, and at least a second, counts as slower
const FEW_RATIO = 2; // to be named on its own, a test must be this much slower, and by at least FEW_MS
const FEW_MS = 2000;

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const keyOf = (flow, name) => `${flow}\n${name}`;

/** key -> the test's usual time in ms, from earlier ledger lines made under the same conditions. */
export function usualTimes(lines, { machine, workers, setup, target }) {
  const seen = new Map();
  for (const l of lines) {
    if (l.machine !== machine || l.workers !== workers || l.setup !== setup || l.target !== target) continue;
    for (const c of l.cases ?? []) {
      if (c.ok !== true || !(c.ms > 0)) continue;
      const k = keyOf(l.flow, c.name);
      seen.set(k, [...(seen.get(k) ?? []), c.ms]);
    }
  }
  return new Map([...seen].filter(([, ms]) => ms.length >= EARLIER).map(([k, ms]) => [k, median(ms.slice(-RECENT))]));
}

/**
 * @param now    the tests that passed in this run: [{ flow, name, label, ms }]
 * @param usual  from usualTimes()
 * @returns null (nothing to say) | { kind: 'all', ratio, slower, of } | { kind: 'some', tests: [{ label, ms, usual }] }
 */
export function judgePace(now, usual) {
  const known = now.filter((t) => t.ms > 0 && usual.has(keyOf(t.flow, t.name))).map((t) => ({ ...t, usual: usual.get(keyOf(t.flow, t.name)) }));
  if (!known.length) return null;
  const slower = known.filter((t) => t.ms >= t.usual * SLOWER && t.ms - t.usual >= 1000);
  const sum = (f) => known.reduce((a, t) => a + f(t), 0);
  const ratio = sum((t) => t.ms) / sum((t) => t.usual);
  // a slow machine doesn't hit every test: a short spell slows the ones that ran during it
  if (known.length >= ENOUGH && ratio >= 1.3 && slower.length / known.length >= 0.3) return { kind: 'all', ratio, slower: slower.length, of: known.length };
  const some = slower.filter((t) => t.ms >= t.usual * FEW_RATIO && t.ms - t.usual >= FEW_MS).sort((a, b) => b.ms / b.usual - a.ms / a.usual);
  return some.length ? { kind: 'some', tests: some.map(({ label, ms, usual: u }) => ({ label, ms, usual: u })) } : null;
}

const s = (ms) => `${(ms / 1000).toFixed(1)}s`;
export function renderPace(p, { windows = false, fullSpeed = false } = {}) {
  if (!p) return null;
  if (p.kind === 'all') {
    const cores =
      windows && !fullSpeed
        ? '\nOn Windows, check this first: were you working in another window? Then Windows may have run the tests on its slow cores. `run.fullSpeed: true` in cuespec.config.mjs prevents that and uses more battery (docs/11-slow-runs.md).'
        : '';
    return (
      `Slower than usual: these tests took ${p.ratio.toFixed(1)}x their usual time (${p.slower} of ${p.of} clearly slower). That many at once points to\n` +
      `the computer or the app's server, not to one test: other programs, power saving, heat, or a busy server. Run it again before you trust this time.${cores}`
    );
  }
  const shown = p.tests.slice(0, 5).map((t) => `  ${t.label}  ${s(t.ms)}, usually ${s(t.usual)}`);
  if (p.tests.length > 5) shown.push(`  ... and ${p.tests.length - 5} more`);
  return `Slower than usual, while the other tests were not:\n${shown.join('\n')}\nIf it happens again, look at what these tests touch: the product may have become slower there.`;
}
