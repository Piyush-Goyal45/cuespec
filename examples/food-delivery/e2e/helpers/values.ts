// Turns a sheet value into what a page object puts in the form. Plain text is used as it is; a token starting
// with "@" stands for something a CSV cell can't hold cleanly:
//
//   @evil:<name>        a string from the hostile registry (hostile.ts)
//   @len:<n>            n characters ("aaaa…"), for length limits
//   @unique:email       a fresh test email          @unique:phone   a fresh phone number
//   @unique:name        a fresh stamped name ("E2E-03-k3x9q2-1 Noodle Bar")
//   @file:<size>        a file of that size, e.g. @file:20KB, @file:12MB
//   @none               no file chosen
//   @ticked / @unticked a checkbox

import { hostile } from './hostile';
import { stamp, uniqueEmail, uniquePhone } from './run';
import type { FieldValue } from './types';

const SIZE = /^(\d+)(KB|MB)$/;

export function resolveValue(raw: string, ctx: { spec: string; field: string }): FieldValue {
  if (!raw.startsWith('@')) return { type: 'text', text: raw };
  const [token, arg = ''] = raw.slice(1).split(':');
  switch (token) {
    case 'evil':
      return { type: 'text', text: hostile(arg) };
    case 'len':
      return { type: 'text', text: 'a'.repeat(Number(arg)) };
    case 'unique':
      if (arg === 'email') return { type: 'text', text: uniqueEmail(ctx.field) };
      if (arg === 'phone') return { type: 'text', text: uniquePhone() };
      if (arg === 'name') return { type: 'text', text: `${stamp(ctx.spec)} Noodle Bar` };
      break;
    case 'file': {
      const m = SIZE.exec(arg);
      if (m) return { type: 'file', name: `${ctx.field}.jpg`, bytes: Number(m[1]) * (m[2] === 'MB' ? 1024 * 1024 : 1024) };
      break;
    }
    case 'none':
      return { type: 'no-file' };
    case 'ticked':
      return { type: 'checkbox', checked: true };
    case 'unticked':
      return { type: 'checkbox', checked: false };
  }
  throw new Error(`Unknown sheet value "${raw}" for field "${ctx.field}" (see helpers/values.ts for the tokens).`);
}
