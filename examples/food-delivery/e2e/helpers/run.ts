// Unique, identifiable test data (e2e/docs/TEST_CODE.md §5: build only, never tear down; namespace every entity; vary
// every value that sits behind a uniqueness rule).
//
// Every entity a test creates carries a stamp like "E2E-16-k3x9q2": the spec number and a run id. Leftovers
// from earlier runs are harmless, and a test only ever asserts about entities carrying its own stamp.

import { randomBytes } from 'node:crypto';

/** One id per test file load. Playwright gives each test file a fresh module registry, so this differs per file. */
const RUN = randomBytes(3).toString('hex');
let counter = 0;

/** A short unique tag for this run: "k3x9q2-1", "k3x9q2-2", … */
export function nextTag(): string {
  counter += 1;
  return `${RUN}-${counter}`;
}

/** "E2E-16-k3x9q2-1": the prefix for names this spec creates. */
export function stamp(spec: string): string {
  return `E2E-${spec}-${nextTag()}`;
}

/** A unique email on the test domain, so a deployed copy of the site could be purged of test data. */
export function uniqueEmail(role: string): string {
  return `e2e-${role}-${nextTag()}@forkful.test`;
}

/** A US-style 10-digit phone number that differs on every call. */
export function uniquePhone(): string {
  return `312${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
}

/** A password that meets the site's rule (8+ characters with a number). Test-only; never a real secret. */
export function testPassword(): string {
  return `pass-${randomBytes(4).toString('hex')}-1`;
}
