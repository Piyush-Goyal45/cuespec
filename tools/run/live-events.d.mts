import type { LiveRun } from './live-file.mjs';
export function runOf(events: object[], isAlive: (pid: number) => boolean): LiveRun | null;
