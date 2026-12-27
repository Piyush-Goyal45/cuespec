// THE registry of awkward inputs (e2e/docs/TEST_CODE.md §7). Sheets refer to them by name, as `@evil:<name>`, because
// pasting raw zero-width or right-to-left characters into a spreadsheet mangles them.
//
// Add a string here once; every looper sheet can then use it.

export const HOSTILE: Readonly<Record<string, string>> = {
  /** Accents and an emoji: a real name the form should ACCEPT (a complex-but-valid case). */
  'accents-emoji': 'Zoë Ørsted 🍜',
  /** Looks empty, isn't: a zero-width space. */
  'zero-width': '\u200B',
  /** Right-to-left text (Arabic). */
  rtl: 'مطعم',
  /** Control characters (a tab and a bell). */
  control: 'Pad\tThai\u0007',
  /** Text that looks like a script. It must be shown as text, never run. */
  script: '<script>alert(1)</script>',
  /** Very long input. */
  'long-10k': 'a'.repeat(10_000),
};

export function hostile(name: string): string {
  const v = HOSTILE[name];
  if (v === undefined) throw new Error(`Unknown hostile string "@evil:${name}". Known: ${Object.keys(HOSTILE).join(', ')}`);
  return v;
}
