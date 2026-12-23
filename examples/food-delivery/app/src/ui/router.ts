// A small router: a list of path patterns, each with a function that builds the screen.

export type Screen = (params: Record<string, string>, query: URLSearchParams) => Promise<Node> | Node;

const routes: { pattern: RegExp; keys: string[]; screen: Screen }[] = [];
let onChange: (screen: Screen, params: Record<string, string>, query: URLSearchParams) => void = () => {};

/** route('/orders/:number', screen) */
export function route(path: string, screen: Screen): void {
  const keys: string[] = [];
  const pattern = new RegExp(
    `^${path.replace(/:([a-zA-Z]+)/g, (_m, key: string) => {
      keys.push(key);
      return '([^/]+)';
    })}$`,
  );
  routes.push({ pattern, keys, screen });
}

export function navigate(path: string, replace = false): void {
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  resolve();
}

export function resolve(): void {
  const { pathname, search } = window.location;
  for (const r of routes) {
    const m = pathname.match(r.pattern);
    if (m) {
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      onChange(r.screen, params, new URLSearchParams(search));
      return;
    }
  }
  onChange(notFound, {}, new URLSearchParams());
}

const notFound: Screen = () => {
  const p = document.createElement('p');
  p.textContent = 'This page does not exist.';
  return p;
};

export function startRouter(render: typeof onChange): void {
  onChange = render;
  window.addEventListener('popstate', resolve);
  // Plain <a href="/…"> links inside the app navigate without a page reload.
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a || a.target || a.origin !== window.location.origin || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    navigate(a.pathname + a.search);
  });
  resolve();
}
