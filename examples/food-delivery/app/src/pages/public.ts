// Screens anyone can open: home + restaurant search, sign up, sign in, the demo inbox, email verification,
// notifications.

import { PLAYGROUND, call, session } from '../client/api';
import { banner, field, h, loading, showFieldErrors, value } from '../ui/dom';
import { currentUser, homeFor } from '../ui/layout';
import { heroPicture, picture } from '../ui/pictures';
import { navigate } from '../ui/router';

export async function home(): Promise<Node> {
  const me = await currentUser();
  if (me && me.role !== 'customer') {
    navigate(homeFor(me.role), true);
    return h('div');
  }
  const results = h('ul', { class: 'results', 'aria-label': 'Restaurants' });
  const search = h('input', {
    id: 'search',
    type: 'search',
    role: 'searchbox',
    'aria-label': 'Search restaurants',
    placeholder: 'Search restaurants',
    oninput: () => void show(),
  });
  let latest = 0;
  async function show(): Promise<void> {
    const ticket = (latest += 1);
    results.replaceChildren(h('li', {}, loading()));
    const r = await call('searchRestaurants', { query: search.value });
    if (ticket !== latest || !r.ok) return; // a newer search has started
    results.replaceChildren(
      ...(r.value.length
        ? r.value.map((x) => h('li', {}, picture(x.name), h('div', { class: 'about' }, h('a', { href: `/r/${x.slug}`, class: 'card' }, x.name), h('span', { class: 'muted' }, ` · ${x.city} · Open`))))
        : [h('li', { class: 'empty' }, 'No restaurants match your search.')]),
    );
  }
  void show();
  return h(
    'section',
    {},
    h(
      'div',
      { class: 'hero' },
      h(
        'div',
        {},
        h('h1', {}, me ? `Hungry, ${me.firstName}?` : 'Good food, delivered.'),
        !me ? h('p', {}, h('a', { href: '/signup', class: 'button' }, 'Sign up'), ' to order, or ', h('a', { href: '/login' }, 'sign in'), '.') : null,
        h('div', { class: 'search' }, search),
      ),
      heroPicture(),
    ),
    results,
  );
}

export function signUp(): Node {
  const alert = banner();
  const form = h(
    'form',
    { novalidate: true, onsubmit: (e: Event) => void submit(e) },
    alert,
    field({ id: 'name', label: 'Full name', autocomplete: 'name' }),
    field({ id: 'email', label: 'Email', type: 'email', autocomplete: 'email' }),
    field({ id: 'phone', label: 'Phone number', type: 'tel', autocomplete: 'tel' }),
    field({ id: 'password', label: 'Password', type: 'password', hint: 'At least 8 characters, with a number.' }),
    h(
      'div',
      { class: 'field check' },
      h('input', { id: 'terms', type: 'checkbox', 'aria-describedby': 'terms-error' }),
      h('label', { for: 'terms' }, 'I accept the ', h('a', { href: '/terms', target: '_blank' }, 'Terms of use (version 3)')),
      h('p', { class: 'error', id: 'terms-error' }),
    ),
    h('button', { type: 'submit' }, 'Create account'),
  );
  async function submit(e: Event): Promise<void> {
    e.preventDefault();
    alert.show();
    const r = await call('signUp', {
      name: value(form, 'name'),
      email: value(form, 'email'),
      phone: value(form, 'phone'),
      password: value(form, 'password'),
      terms: (form.querySelector('#terms') as HTMLInputElement).checked,
    });
    if (r.ok) return navigate(`/check-email?to=${encodeURIComponent(r.value.email)}`);
    showFieldErrors(form, r.fields);
    alert.show(r.banner);
  }
  return h('section', { class: 'narrow' }, h('h1', {}, 'Create your account'), form);
}

export function checkEmail(_p: Record<string, string>, q: URLSearchParams): Node {
  return h(
    'section',
    { class: 'narrow' },
    h('h1', {}, 'Check your email'),
    h('p', {}, 'We sent a link to ', h('strong', {}, q.get('to') ?? 'your email'), '. Open it to verify your account.'),
    h('p', { class: 'muted' }, 'No real email is sent: open the ', h('a', { href: '/inbox' }, 'demo inbox'), '.'),
  );
}

export async function verify(_p: Record<string, string>, q: URLSearchParams): Promise<Node> {
  const r = await call('verifyEmail', { user: q.get('user') ?? '' });
  if (!r.ok) return h('section', { class: 'narrow' }, h('h1', {}, 'Link not valid'), h('p', { role: 'alert' }, r.banner ?? ''));
  session.set(r.value.userId);
  navigate('/', true);
  return h('div');
}

export function signIn(): Node {
  const alert = banner();
  const form = h(
    'form',
    { onsubmit: (e: Event) => void submit(e) },
    alert,
    field({ id: 'email', label: 'Email', type: 'email', autocomplete: 'username' }),
    field({ id: 'password', label: 'Password', type: 'password', autocomplete: 'current-password' }),
    h('button', { type: 'submit' }, 'Sign in'),
  );
  async function submit(e: Event): Promise<void> {
    e.preventDefault();
    const r = await call('signIn', { email: value(form, 'email'), password: value(form, 'password') });
    if (!r.ok) return alert.show(r.banner);
    session.set(r.value.userId);
    navigate(homeFor(r.value.role));
  }
  return h(
    'section',
    { class: 'narrow' },
    h('h1', {}, 'Sign in'),
    form,
    PLAYGROUND
      ? h('p', { class: 'muted' }, 'The example accounts use the password demo-pass-1 (admin: admin@forkful.test / forkful-admin-1), or pick one in the bar above.')
      : null,
  );
}

export async function inbox(_p: Record<string, string>, q: URLSearchParams): Promise<Node> {
  const to = h('input', { id: 'to', type: 'search', value: q.get('to') ?? '', placeholder: 'someone@example.com' });
  const list = h('ul', { class: 'mail', 'aria-label': 'Emails' });
  let latest = 0;
  async function show(): Promise<void> {
    const ticket = (latest += 1);
    list.replaceChildren(h('li', {}, loading()));
    const r = await call('inbox', { to: to.value });
    if (ticket !== latest || !r.ok) return; // a newer search has started: never show its older answer
    list.replaceChildren(
      ...(r.value.length
        ? r.value.map((m) =>
            h(
              'li',
              { 'aria-label': `Email: ${m.subject}` },
              h('p', { class: 'muted' }, `To ${m.to} · ${new Date(m.sentAt).toLocaleString()}`),
              h('h2', {}, m.subject),
              h('p', {}, m.body),
              m.link ? h('a', { href: m.link.href, class: 'button' }, m.link.label) : null,
            ),
          )
        : [h('li', { class: 'empty' }, 'No emails yet.')]),
    );
  }
  void show();
  return h(
    'section',
    {},
    h('h1', {}, 'Demo inbox'),
    h('p', { class: 'muted' }, 'Every email Forkful sends lands here instead of a real mailbox (like a mail catcher in a test setup).'),
    h('div', { class: 'field' }, h('label', { for: 'to' }, 'Show emails to'), to, h('button', { type: 'button', onclick: () => void show() }, 'Show')),
    list,
  );
}

export async function notices(): Promise<Node> {
  const r = await call('notices');
  const items = r.ok ? r.value : [];
  return h(
    'section',
    {},
    h('h1', {}, 'Notifications'),
    h(
      'ul',
      { class: 'list', 'aria-label': 'Notifications' },
      items.length ? items.map((n) => h('li', {}, h('p', {}, n.text), h('p', { class: 'muted' }, new Date(n.at).toLocaleString()))) : h('li', { class: 'empty' }, 'Nothing new.'),
    ),
  );
}

export function terms(): Node {
  return h('section', { class: 'narrow' }, h('h1', {}, 'Terms of use (version 3)'), h('p', {}, 'Forkful is a demo. Nothing you order is real, and nothing is charged.'));
}
