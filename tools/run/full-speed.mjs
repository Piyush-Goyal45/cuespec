/**
 * FULL SPEED ON WINDOWS. Work in another window while your tests run, and Windows may move the whole run to the slow,
 * power-saving cores: the same suite took 35 s and 75 s. This marks the programs of this run, and only those, as "full
 * speed" until the run ends. What we measured: docs/11-slow-runs.md. Nothing happens on macOS and Linux.
 *
 * It uses more battery, so a person decides: `run.fullSpeed: true` in cuespec.config.mjs, or E2E_FULL_SPEED=on / off for one run.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'full-speed.ps1');

export function wantsFullSpeed({ platform = process.platform, setting = false, env = process.env.E2E_FULL_SPEED } = {}) {
  if (platform !== 'win32') return false;
  if (env) return !/^(off|0|false|no)$/i.test(env);
  return setting === true;
}

/**
 * Starts the helper. `launch` is the runner's own, so the helper stops with everything else it started. It must never
 * break a run: where a company blocks PowerShell, the tests simply run at the speed Windows gives them.
 */
export function keepFullSpeed(launch, rootId = process.pid) {
  const state = { on: false };
  const helper = launch('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-RootId', String(rootId)], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  helper.stdout?.on('data', (d) => {
    if (String(d).includes('on')) state.on = true;
  });
  helper.on('error', () => {});
  helper.unref();
  helper.stdout?.unref?.();
  return state;
}
