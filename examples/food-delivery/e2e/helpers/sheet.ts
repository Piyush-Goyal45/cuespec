// THE doorway for a looper sheet (e2e/docs/TEST_CODE.md §7). Reads the CSV that sits next to the flow on the canvas, so
// the canvas and the test read the SAME rows. It checks every row and fails loudly before any test runs; typed
// objects come out.
//
// Sheet layout (header, then rows):
//   id,field,value,kind,expected,expectedMessage
//   baseline,<field>,<valid value>,positive-baseline,accepted,      ← one row per field: the valid form
//   golden,-,,positive-baseline,accepted,                           ← the baseline, unchanged
//   empty-name,name,,empty-required,refused,Enter your name         ← the baseline with ONE field swapped
//
// Read it synchronously at the top of the spec file: Playwright registers tests in a first pass, and rows that
// arrived later (async) would register zero tests.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CASE_KINDS, type CaseKind, type FieldValue, type Sheet, type SheetCase } from './types';
import { resolveValue } from './values';

const DATA = path.resolve(__dirname, '../../data/canvas');
const HEADER = 'id,field,value,kind,expected,expectedMessage';

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

/** Load sections/<section>/<sheetRef> from a canvas ('web' unless said otherwise). */
export function readSheet(section: string, sheetRef: string, canvas = 'web'): Sheet {
  const file = path.join(DATA, canvas, 'sections', section, sheetRef);
  const [header, ...rows] = parseCsv(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const where = `${canvas}/${section}/${sheetRef}`;
  if (header?.join(',') !== HEADER) throw new Error(`${where}: the header must be "${HEADER}"`);

  const baseline: Record<string, string> = {};
  const cases: SheetCase[] = [];
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    const line = `${where} line ${i + 2}`;
    if (r.length !== 6) throw new Error(`${line}: expected 6 cells, found ${r.length}`);
    const [id, field, value, kind, expected, expectedMessage] = r as [string, string, string, string, string, string];
    if (!(CASE_KINDS as readonly string[]).includes(kind)) throw new Error(`${line}: unknown kind "${kind}"`);
    if (expected !== 'accepted' && expected !== 'refused') throw new Error(`${line}: expected must be accepted or refused`);
    if (expected === 'refused' && !expectedMessage) throw new Error(`${line}: a refused row needs the app's real message`);
    if (id === 'baseline') {
      baseline[field] = value;
      return;
    }
    if (seen.has(id)) throw new Error(`${line}: duplicate id "${id}"`);
    seen.add(id);
    if (field !== '-' && !(field in baseline)) throw new Error(`${line}: field "${field}" has no baseline value`);
    cases.push({ id, field, value, kind: kind as CaseKind, expected, expectedMessage });
  });
  if (!Object.keys(baseline).length) throw new Error(`${where}: no baseline rows`);
  if (!cases.length) throw new Error(`${where}: no cases`);
  return { baseline, cases };
}

/**
 * The test ids of a sheet's cases: E2E-21-001, -002, … They step over `taken`, the numbers of the other tests in the file, so a
 * new row at the end gets a free number and no test that exists changes its own.
 */
export function caseIds(sheet: Sheet, spec: string, taken: readonly number[] = []): string[] {
  let n = 0;
  return sheet.cases.map(() => {
    do n += 1;
    while (taken.includes(n));
    return `E2E-${spec}-${String(n).padStart(3, '0')}`;
  });
}

/** The form values for one case: the baseline with the case's one field swapped in. */
export function formFor(sheet: Sheet, c: SheetCase): Record<string, string> {
  return c.field === '-' ? { ...sheet.baseline } : { ...sheet.baseline, [c.field]: c.value };
}

/** The same, with every token resolved (see values.ts): what a page object puts in the form. */
export function valuesFor(sheet: Sheet, c: SheetCase, spec: string): Record<string, FieldValue> {
  const out: Record<string, FieldValue> = {};
  for (const [field, raw] of Object.entries(formFor(sheet, c))) out[field] = resolveValue(raw, { spec, field });
  return out;
}

/** The text a resolved field holds (for building the Login a golden returns). */
export function textOf(values: Readonly<Record<string, FieldValue>>, field: string): string {
  const v = values[field];
  if (v?.type !== 'text') throw new Error(`Field "${field}" holds no text`);
  return v.text;
}

/** The sheet's unchanged-baseline row (id "golden"): what goldens fill. */
export function goldenCase(sheet: Sheet): SheetCase {
  const c = sheet.cases.find((x) => x.id === 'golden');
  if (!c) throw new Error('The sheet has no "golden" row');
  return c;
}
