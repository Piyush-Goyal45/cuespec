/** Is there a phone or a simulator to test on? Asked before anything starts, so a missing one costs a second, not a run. */
import { execFileSync } from 'node:child_process';

/** Connected devices as adb lists them, or null when adb isn't installed. */
export function devices() {
  try {
    return parseDevices(execFileSync('adb', ['devices'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20_000, windowsHide: true }));
  } catch {
    return null;
  }
}

export const parseDevices = (text) =>
  text
    .split('\n')
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p.length >= 2 && !p[0].startsWith('*'))
    .map(([id, state]) => ({ id, ready: state === 'device', state }));

/**
 * The device to use, or why there is none. `wanted` = E2E_DEVICE. Without it: the only one that is ready, an emulator
 * first. Never a guess between two phones.
 * @returns {{ id: string } | { problem: string }}
 */
export function chooseDevice(list, wanted) {
  if (list === null) return { problem: "No phone can be reached: Android's adb tool isn't installed (it comes with Android Studio's platform tools)" };
  if (wanted) {
    const found = list.find((d) => d.id === wanted);
    if (found?.ready) return { id: wanted };
    return { problem: found ? why(found) : `The phone or simulator "${wanted}" (E2E_DEVICE) is not connected. Connected now: ${list.map((d) => d.id).join(', ') || 'none'}` };
  }
  const ready = list.filter((d) => d.ready);
  const emulators = ready.filter((d) => d.id.startsWith('emulator-'));
  if (ready.length === 1) return { id: ready[0].id };
  if (emulators.length === 1) return { id: emulators[0].id };
  if (ready.length > 1) return { problem: `Several devices are connected: ${ready.map((d) => d.id).join(', ')}. Say which one with E2E_DEVICE=<id>` };
  return { problem: list.length ? why(list[0]) : 'No phone or simulator is connected. Plug in a phone with USB debugging on, or start an Android emulator' };
}

const why = (d) =>
  d.state === 'unauthorized'
    ? `The phone ${d.id} is connected but hasn't allowed this computer yet: unlock it and tap "Allow" on the USB debugging question`
    : `The phone ${d.id} is connected but not ready (${d.state}): unlock it, or unplug it and plug it in again`;
