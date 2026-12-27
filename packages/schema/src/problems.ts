import type { z } from 'zod';

/**
 * A schema error as sentences a person can act on: "step "pay": action can't be empty", not a dump of the validator's
 * own objects. `raw` is the data that was checked, used to name the card.
 */
export function describeProblems(error: z.ZodError, raw?: unknown): string {
  const list = (raw as { nodes?: { id?: unknown }[]; edges?: { id?: unknown }[] } | undefined) ?? {};
  const lines = error.issues.map((issue) => {
    const [head, index, ...rest] = issue.path;
    const item = typeof index === 'number' && (head === 'nodes' || head === 'edges') ? list[head]?.[index] : undefined;
    const where = item ? `${head === 'nodes' ? 'card' : 'line'} "${typeof item.id === 'string' ? item.id : `number ${Number(index) + 1}`}"` : '';
    const field = (item ? rest : issue.path).join('.');
    const empty = issue.code === 'too_small' && (issue as { origin?: string }).origin === 'string';
    const missing = issue.code === 'invalid_type' && /received undefined/.test(issue.message);
    const what = empty ? "can't be empty" : missing ? 'is missing' : issue.message;
    return [where && `${where}:`, field, what].filter(Boolean).join(' ');
  });
  return [...new Set(lines)].join('; ');
}

/** `JSON.parse` that says which file is broken and where. */
export function parseJsonFile(text: string, file: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error: unknown) {
    const at = /position (\d+)/.exec(String(error));
    const line = at ? text.slice(0, Number(at[1])).split('\n').length : text.split('\n').length;
    throw new Error(`${file} is not valid JSON: look near line ${line} (often a missing comma, quote or bracket)`);
  }
}
