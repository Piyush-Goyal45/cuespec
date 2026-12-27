export type TestState = 'waiting' | 'running' | 'passed' | 'failed' | 'blocked' | 'skipped';
export interface LiveTest {
  s: TestState;
  /** when it started */
  at?: number;
  ms?: number;
  error?: string;
  /** a known bug that still fails, as expected */
  known?: boolean;
  /** the test that failed, so this one didn't run */
  cause?: string;
}
export interface LiveRun {
  id: string;
  by: string;
  startedAt: number;
  endedAt: number | null;
  /** it ended without saying so: stopped by hand, or crashed */
  stopped: boolean;
  tests: Record<string, LiveTest>;
}
export function liveFile(dataDir: string): string;
export function tellLive(
  dataDir: string,
  run: { by: string; tests: string[] },
): {
  start(id: string): void;
  end(id: string, result: { status: TestState; ms?: number; error?: string | null; known?: boolean }): void;
  blocked(id: string, cause: string): void;
  done(): void;
};
export function readEvents(text: string, isAlive?: (pid: number) => boolean): LiveRun | null;
export function readLive(dataDir: string, seen?: string): { stamp: string; run: LiveRun | null } | null;
