// The ONE switch between the two setup modes (e2e/CLAUDE.md, "Setup modes").
//
//   E2E_SETUP=api   reachers build their starting state through the app's own API (the default here)
//   E2E_SETUP=ui    reachers build it through the screens, every time (full-UI mode)
//
// Only REACHERS read this. Goldens are always UI, and every spec runs the same way in both modes.

export type SetupMode = 'ui' | 'api';

export function setupMode(): SetupMode {
  const v = process.env.E2E_SETUP ?? 'api';
  if (v !== 'ui' && v !== 'api') throw new Error(`E2E_SETUP must be "ui" or "api", got "${v}"`);
  return v;
}

/** The label for a SETUP step built by a reacher, so the trace and UI mode show how it ran: "SETUP (api)". */
export function setupLabel(): string {
  return `SETUP (${setupMode()})`;
}
