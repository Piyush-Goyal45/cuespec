// Types shared by the helpers, page objects and specs. (CueSpec rule: types live in a sibling types.ts; no `any`.)

/** A sign-in the tests can reuse. */
export interface Login {
  readonly email: string;
  readonly password: string;
  /** What the header shows after sign-in ("Signed in as …"). */
  readonly firstName: string;
}

export interface RestaurantLogin extends Login {
  readonly restaurantName: string;
}

/** The kinds of looper rows (e2e/docs/TEST_CODE.md §7). A complex value the field should ACCEPT is a positive case. */
export const CASE_KINDS = [
  'positive-baseline',
  'complex-but-valid',
  'empty-required',
  'whitespace-only',
  'type-mismatch',
  'boundary',
  'over-length',
  'format-invalid',
  'duplicate',
  'complex-char-reject',
] as const;
export type CaseKind = (typeof CASE_KINDS)[number];

/** One row of a looper sheet: the baseline with ONE field swapped. */
export interface SheetCase {
  readonly id: string;
  /** The form field this row changes ('-' for the unchanged baseline). */
  readonly field: string;
  /** The raw sheet value; may be a token such as @evil:zero-width (see values.ts). */
  readonly value: string;
  readonly kind: CaseKind;
  readonly expected: 'accepted' | 'refused';
  /** The app's real message for a refused row; empty for an accepted one. */
  readonly expectedMessage: string;
}

export interface Sheet {
  /** One valid value for every field the workflow fills. */
  readonly baseline: Readonly<Record<string, string>>;
  readonly cases: readonly SheetCase[];
}

/** A sheet value turned into something a page object can put in the form. */
export type FieldValue =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'file'; readonly name: string; readonly bytes: number }
  | { readonly type: 'no-file' }
  | { readonly type: 'checkbox'; readonly checked: boolean };
