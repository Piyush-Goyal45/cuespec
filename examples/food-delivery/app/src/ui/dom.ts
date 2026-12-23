// A tiny helper to build HTML elements in plain TypeScript, so the screens read top to bottom without a framework.
//   h('button', { type: 'button', onclick: save }, 'Save dish')

type Child = Node | string | number | false | null | undefined | Child[];
type Attrs = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2), value as EventListener);
    } else if (key === 'class') {
      el.className = String(value);
    } else if (key === 'value' || key === 'checked' || key === 'disabled' || key === 'selected') {
      (el as unknown as Record<string, unknown>)[key] = value;
      if (key === 'disabled' && value === true) el.setAttribute('disabled', '');
    } else {
      el.setAttribute(key, value === true ? '' : String(value));
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
}

/** A labelled input with its own error slot, wired the accessible way (label + aria-describedby). */
export function field(opts: {
  id: string;
  label: string;
  type?: string;
  value?: string;
  hint?: string;
  autocomplete?: string;
  input?: HTMLElement; // a custom control (select, textarea) instead of an <input>
}): HTMLElement {
  const control =
    opts.input ??
    h('input', {
      id: opts.id,
      name: opts.id,
      type: opts.type ?? 'text',
      value: opts.value ?? '',
      autocomplete: opts.autocomplete,
    });
  control.setAttribute('aria-describedby', `${opts.id}-error`);
  return h(
    'div',
    { class: 'field' },
    h('label', { for: opts.id }, opts.label),
    opts.hint ? h('p', { class: 'hint' }, opts.hint) : null,
    control,
    h('p', { class: 'error', id: `${opts.id}-error` }),
  );
}

export function select(id: string, options: [string, string][], value = ''): HTMLSelectElement {
  return h(
    'select',
    { id, name: id },
    options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)),
  );
}

/** Show each field's message next to it (and clear the others). Returns true when there were problems. */
export function showFieldErrors(root: HTMLElement, fields: Record<string, string> | undefined): boolean {
  root.querySelectorAll<HTMLElement>('.error').forEach((p) => (p.textContent = ''));
  root.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  if (!fields) return false;
  for (const [name, message] of Object.entries(fields)) {
    const slot = root.querySelector<HTMLElement>(`#${name}-error`);
    if (slot) slot.textContent = message;
    root.querySelector(`#${name}`)?.setAttribute('aria-invalid', 'true');
  }
  return Object.keys(fields).length > 0;
}

/** A banner for refusals: role="alert" so screen readers (and tests) find it. Empty text hides it. */
export function banner(): HTMLElement & { show: (text?: string) => void } {
  const el = h('div', { role: 'alert', class: 'banner', hidden: true }) as unknown as HTMLElement & {
    show: (text?: string) => void;
  };
  el.show = (text?: string) => {
    el.textContent = text ?? '';
    el.hidden = !text;
  };
  return el;
}

export const value = (root: ParentNode, id: string): string =>
  (root.querySelector(`#${id}`) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null)?.value ?? '';

export const loading = (): HTMLElement => h('p', { class: 'loading' }, 'Loading…');
