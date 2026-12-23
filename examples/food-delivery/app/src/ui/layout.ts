// The frame around every screen: the header with role-specific navigation, the cart count, and (in the hosted
// playground only) a bar to switch between demo accounts.

import { PLAYGROUND, call, playgroundAccounts, resetPlayground, session } from '../client/api';
import { cart } from './cart';
import { h } from './dom';
import { navigate, resolve } from './router';

export interface Me {
  id: string;
  role: 'customer' | 'restaurant' | 'admin' | 'courier';
  name: string;
  firstName: string;
  email: string;
  unread: number;
  restaurantStatus?: string;
}

export async function currentUser(): Promise<Me | null> {
  if (!session.get()) return null;
  const r = await call('me');
  return r.ok ? (r.value as Me | null) : null;
}

export function homeFor(role: Me['role']): string {
  return { customer: '/', restaurant: '/restaurant', admin: '/admin/partners', courier: '/courier' }[role];
}

function signOut(): void {
  session.set(null);
  navigate('/');
}

export function header(me: Me | null): HTMLElement {
  const links: HTMLElement[] = [];
  const a = (href: string, text: string): HTMLElement => h('a', { href }, text);
  if (!me) {
    links.push(a('/login', 'Sign in'), a('/signup', 'Sign up'), a('/partner', 'Partner with us'));
  } else {
    if (me.role === 'customer') {
      links.push(
        a('/orders', 'My orders'),
        h('a', { href: cart.slug() ? `/r/${cart.slug()}` : '/', class: 'cart-link', 'aria-label': 'Cart' },
          'Cart ', h('span', { class: 'pill', 'data-testid': 'cart-count' }, String(cart.count()))),
      );
    }
    if (me.role === 'restaurant') links.push(a('/restaurant', 'My restaurant'), a('/restaurant/menu', 'Menu'), a('/restaurant/orders', 'Orders'));
    if (me.role === 'admin') links.push(a('/admin/partners', 'Partners'), a('/admin/customers', 'Customers'), a('/admin/couriers', 'Couriers'));
    if (me.role === 'courier') links.push(a('/courier', 'Deliveries'));
    links.push(a('/notifications', `Notifications (${me.unread})`));
    links.push(h('span', { class: 'who', 'aria-label': 'Signed in as' }, me.firstName));
    links.push(h('button', { type: 'button', class: 'link', onclick: signOut }, 'Sign out'));
  }
  return h(
    'header',
    { class: 'top' },
    h('a', { href: me ? homeFor(me.role) : '/', class: 'brand' }, '🍜 Forkful'),
    h('nav', { 'aria-label': 'Main' }, links),
  );
}

export function playgroundBar(): HTMLElement | null {
  if (!PLAYGROUND) return null;
  const accounts = playgroundAccounts();
  const picker = h(
    'select',
    {
      id: 'act-as',
      onchange: (e: Event) => {
        const id = (e.target as HTMLSelectElement).value;
        session.set(id || null);
        navigate('/', true);
      },
    },
    h('option', { value: '' }, 'Signed out'),
    accounts.map((acc) => h('option', { value: acc.id, selected: acc.id === session.get() }, acc.label)),
  );
  return h(
    'div',
    { class: 'playground' },
    h('span', {}, 'Playground: everything stays in this browser. '),
    h('label', { for: 'act-as' }, 'Act as '),
    picker,
    h('button', { type: 'button', class: 'link light', onclick: () => { resetPlayground(); navigate('/', true); resolve(); } }, 'Reset playground'),
  );
}

export function footer(): HTMLElement {
  return h(
    'footer',
    {},
    h('a', { href: '/inbox' }, 'Demo inbox'),
    ' · Forkful is a made-up app for learning end-to-end testing with ',
    h('strong', {}, 'CueSpec'),
    '.',
  );
}
