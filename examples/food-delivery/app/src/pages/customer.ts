// Customer screens: a restaurant's page with the cart, checkout (address + card), the confirmation, and orders.

import { call } from '../client/api';
import type { Address } from '../domain/types';
import { STATES, money } from '../domain/rules';
import { cart } from '../ui/cart';
import { banner, field, h, loading, select, showFieldErrors, value } from '../ui/dom';
import { currentUser } from '../ui/layout';
import { picture } from '../ui/pictures';
import { navigate, resolve } from '../ui/router';

const STATE_OPTIONS: [string, string][] = [['', 'Choose…'], ...Object.entries(STATES).map(([k, v]) => [k, v] as [string, string])];

export async function restaurantPage(p: Record<string, string>): Promise<Node> {
  const r = await call('restaurantPage', { slug: p.slug });
  if (!r.ok) return h('section', {}, h('h1', {}, 'Restaurant'), h('p', { role: 'alert' }, r.banner ?? ''));
  const x = r.value;
  const me = await currentUser();
  const cartPanel = h('aside', { class: 'cart', 'aria-label': 'Your cart' });
  // Only this part and the button change with the cart. The note is never replaced: somebody may be typing in it.
  const contents = h('div', { class: 'cart-contents' });
  const note = h('textarea', { id: 'note', rows: 2, oninput: () => cart.setNote(note.value) });
  const checkoutButton = h('button', { type: 'button', disabled: true, onclick: () => navigate('/checkout') }, 'Checkout');

  let latest = 0;
  async function drawCart(): Promise<void> {
    const ticket = (latest += 1);
    const c = cart.state();
    const mine = c.slug === x.slug ? c.items : [];
    const q = await call('quote', { slug: x.slug, items: mine.map((i) => ({ dishId: i.dishId, qty: i.qty })) });
    const quote = q.ok ? q.value : null;
    if (ticket !== latest) return; // the cart has changed again since
    checkoutButton.disabled = !mine.length || !quote || quote.shortBy > 0 || quote.unavailable > 0;
    const saved = cart.state(); // read again: the note may have grown while we asked for the prices
    const words = saved.slug === x.slug ? saved.note : '';
    if (note.value !== words) note.value = words;
    const parts: (HTMLElement | null)[] = [
      h('h2', {}, 'Your cart'),
      mine.length
        ? h('ul', { class: 'list' }, mine.map((i) => h('li', {}, `${i.qty} × ${i.name}`, ' ', h('button', { type: 'button', class: 'link', 'aria-label': `Remove one ${i.name}`, onclick: () => { cart.remove(i.dishId); void drawCart(); refreshCount(); } }, 'Remove'))))
        : h('p', { class: 'empty' }, 'Your cart is empty.'),
      quote && mine.length ? h('p', { 'data-testid': 'cart-subtotal' }, `Subtotal ${money(quote.subtotal)}`) : null,
      quote && quote.unavailable > 0 ? h('p', { class: 'warn' }, 'One item is no longer available') : null,
      quote && mine.length && quote.shortBy > 0 ? h('p', { class: 'warn' }, `Add ${money(quote.shortBy)} more to order`) : null,
    ];
    contents.replaceChildren(...parts.filter((n) => n !== null));
    if (!cartPanel.firstChild) cartPanel.append(contents, field({ id: 'note', label: 'Note for the restaurant', input: note }), checkoutButton);
  }

  function refreshCount(): void {
    const pill = document.querySelector('[data-testid="cart-count"]');
    if (pill) pill.textContent = String(cart.count());
  }

  void drawCart();
  return h(
    'section',
    {},
    h(
      'div',
      { class: 'shop-head' },
      picture(x.name),
      h('div', {}, h('h1', {}, x.name), h('p', { class: 'status' }, 'Open'), h('p', { class: 'muted' }, `Minimum order ${money(x.minimumOrder)}`)),
    ),
    h(
      'div',
      { class: 'shop' },
      h(
        'div',
        { class: 'grid' },
        x.dishes.map((d) =>
          h(
            'article',
            { class: 'dish', 'aria-label': d.name },
            picture(d.name),
            h('h3', {}, d.name),
            h('p', { class: 'muted' }, d.description),
            h('p', { class: 'price' }, money(d.price)),
            d.soldOut ? h('span', { class: 'tag' }, 'Sold out') : null,
            h('button', {
              type: 'button',
              disabled: d.soldOut || me?.role !== 'customer',
              onclick: () => { cart.add(x.slug, d); void drawCart(); refreshCount(); },
            }, 'Add'),
          ),
        ),
      ),
      me?.role === 'customer' ? cartPanel : h('aside', { class: 'cart' }, h('p', {}, h('a', { href: '/login' }, 'Sign in'), ' to order.')),
    ),
  );
}

// The card fields live in their own frame, as with a real payment provider: the shop's page never touches them
// directly. (Tests reach them with frameLocator — a useful thing to practise.)
const CARD_FRAME = `<!doctype html><html><head><style>
  body{font:15px system-ui,sans-serif;margin:0;padding:8px}input{display:block;width:100%;box-sizing:border-box;margin:0 0 8px;padding:8px;border:1px solid #bbb;border-radius:6px;font:inherit}
  .row{display:flex;gap:8px}.row input{flex:1}</style></head><body>
  <input id="number" placeholder="Card number" inputmode="numeric" autocomplete="cc-number" aria-label="Card number">
  <div class="row"><input id="expiry" placeholder="MM / YY" aria-label="Expiry date"><input id="cvc" placeholder="CVC" aria-label="Security code"></div>
  </body></html>`;

export async function checkout(): Promise<Node> {
  const c = cart.state();
  if (!c.slug || !c.items.length) return h('section', {}, h('h1', {}, 'Checkout'), h('p', {}, 'Your cart is empty. ', h('a', { href: '/' }, 'Find a restaurant'), '.'));
  const q = await call('quote', { slug: c.slug, items: c.items.map((i) => ({ dishId: i.dishId, qty: i.qty })) });
  if (!q.ok) return h('p', { role: 'alert' }, q.banner ?? '');
  const quote = q.value;
  const alert = banner();
  let address: Address | null = null;

  const addressForm = h(
    'form',
    { novalidate: true, 'aria-label': 'Delivery address', onsubmit: (e: Event) => void useAddress(e) },
    h('h2', {}, 'Delivery address'),
    field({ id: 'street', label: 'Street address', autocomplete: 'address-line1' }),
    field({ id: 'apartment', label: 'Apartment, suite (optional)', autocomplete: 'address-line2' }),
    field({ id: 'city', label: 'City', autocomplete: 'address-level2' }),
    field({ id: 'state', label: 'State', input: select('state', STATE_OPTIONS) }),
    field({ id: 'zip', label: 'ZIP code', autocomplete: 'postal-code' }),
    h('button', { type: 'submit', class: 'secondary' }, 'Use this address'),
  );
  const fees = h('p', { class: 'muted', 'aria-live': 'polite' });
  const frame = h('iframe', { title: 'Secure card payment input frame', srcdoc: CARD_FRAME, class: 'card-frame' }) as HTMLIFrameElement;
  const pay = h('button', { type: 'button', disabled: true, onclick: () => void placeOrder() }, `Pay ${money(quote.total)}`);

  async function useAddress(e: Event): Promise<void> {
    e.preventDefault();
    const a = {
      street: value(addressForm, 'street'),
      apartment: value(addressForm, 'apartment'),
      city: value(addressForm, 'city'),
      state: value(addressForm, 'state'),
      zip: value(addressForm, 'zip'),
    };
    const r = await call('checkAddress', a);
    const bad = !r.ok;
    showFieldErrors(addressForm, r.ok ? undefined : r.fields);
    address = bad ? null : a;
    pay.disabled = bad;
    fees.textContent = bad ? '' : `Delivery ${money(r.ok ? r.value.deliveryFee : 0)} · Service fee ${money(quote.serviceFee)}`;
  }

  async function placeOrder(): Promise<void> {
    if (!address) return;
    alert.show();
    const doc = frame.contentDocument!;
    const read = (id: string) => (doc.getElementById(id) as HTMLInputElement).value;
    pay.disabled = true;
    const current = cart.state();
    const r = await call('placeOrder', {
      slug: current.slug!,
      items: current.items.map((i) => ({ dishId: i.dishId, qty: i.qty })),
      note: current.note,
      address,
      card: { number: read('number'), expiry: read('expiry'), cvc: read('cvc') },
    });
    pay.disabled = false;
    if (!r.ok) {
      showFieldErrors(addressForm, r.fields);
      return alert.show(r.banner); // the cart and the address stay exactly as they were
    }
    cart.clear();
    navigate(`/orders/confirmation?no=${r.value.number}&total=${r.value.total}`);
  }

  return h(
    'section',
    { class: 'narrow' },
    h('h1', {}, 'Checkout'),
    h('ul', { class: 'list', 'aria-label': 'Order summary' }, c.items.map((i) => h('li', {}, `${i.qty} × ${i.name} · ${money(i.price * i.qty)}`))),
    h('p', {}, `Subtotal ${money(quote.subtotal)}`),
    addressForm,
    fees,
    h('h2', {}, 'Payment'),
    h('p', { class: 'muted' }, 'Test cards: 4242 4242 4242 4242 is accepted; 4000 0000 0000 0002 is always declined.'),
    frame,
    alert,
    pay,
  );
}

export function confirmation(_p: Record<string, string>, q: URLSearchParams): Node {
  const no = q.get('no') ?? '';
  return h(
    'section',
    { class: 'narrow' },
    h('h1', {}, 'Thank you!'),
    h('p', { class: 'big' }, `Order #${no}`),
    h('p', {}, 'Total ', h('strong', { 'data-testid': 'confirmation-total' }, money(Number(q.get('total') ?? 0)))),
    h('p', {}, h('a', { href: `/orders/${no}` }, 'Track your order'), ' · ', h('a', { href: '/orders' }, 'My orders')),
  );
}

export async function myOrders(): Promise<Node> {
  const list = h('ul', { class: 'list', 'aria-label': 'My orders' }, h('li', {}, loading()));
  void (async () => {
    const r = await call('myOrders');
    if (!r.ok) return list.replaceChildren(h('li', { role: 'alert' }, r.banner ?? ''));
    list.replaceChildren(
      ...(r.value.length
        ? r.value.map((o) =>
            h('li', { 'aria-label': `Order ${o.number}` },
              h('a', { href: `/orders/${o.number}` }, h('strong', {}, `Order ${o.number}`)),
              ` · ${o.restaurant} · `,
              h('span', { class: 'status-text' }, o.statusText),
              h('span', { class: 'muted' }, ` · ${money(o.total)}`)))
        : [h('li', { class: 'empty' }, "You haven't ordered yet.")]),
    );
  })();
  return h('section', {}, h('h1', {}, 'My orders'), list);
}

export async function myOrder(p: Record<string, string>): Promise<Node> {
  const r = await call('myOrder', { number: p.number });
  if (!r.ok) return h('p', { role: 'alert' }, r.banner ?? '');
  const o = r.value;
  const alert = banner();
  let cancelArea: HTMLElement | null = null;
  if (o.canCancel) {
    const dialog = h(
      'div',
      { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Cancel order', class: 'dialog', hidden: true },
      h('p', {}, o.status === 'preparing'
        ? `Food already being made: you get ${money(o.cancelRefund)} back (fees only).`
        : `You get a full refund of ${money(o.cancelRefund)}.`),
      h('div', { class: 'actions' },
        h('button', {
          type: 'button',
          class: 'danger',
          onclick: async () => {
            const res = await call('cancelOrder', { number: o.number });
            if (res.ok) return resolve();
            dialog.hidden = true;
            alert.show(res.banner);
          },
        }, 'Cancel order'),
        h('button', { type: 'button', class: 'secondary', onclick: () => (dialog.hidden = true) }, 'Keep order')),
    );
    cancelArea = h('div', {}, h('button', { type: 'button', class: 'danger', onclick: () => (dialog.hidden = false) }, 'Cancel order'), dialog);
  } else if (['ready', 'courier-assigned', 'on-the-way'].includes(o.status)) {
    cancelArea = h('p', { class: 'muted' }, 'Your order is ready and can no longer be cancelled. Contact support.');
  }
  return h(
    'section',
    { class: 'narrow' },
    h('h1', {}, `Order ${o.number}`),
    h('p', { class: 'status', 'aria-label': 'Order status' }, o.statusText),
    alert,
    o.status === 'rejected' ? h('p', {}, `Reason: ${o.rejectReason}. Refund of ${money(o.refund ?? 0)} on its way.`) : null,
    o.status === 'cancelled'
      ? h('p', {}, o.refund === o.total ? `Full refund of ${money(o.refund ?? 0)}` : `Refund of ${money(o.refund ?? 0)}`)
      : null,
    o.deliveryCode ? h('p', { class: 'code' }, 'Your delivery code: ', h('strong', {}, o.deliveryCode)) : null,
    o.status === 'delivered' ? h('p', {}, `Receipt: ${money(o.total)} · `, h('a', { href: `/orders/${o.number}` }, 'Rate your order')) : null,
    h('h2', {}, o.restaurant),
    h('ul', { class: 'list', 'aria-label': 'Items' }, o.items.map((i) => h('li', {}, `${i.qty} × ${i.name} · ${money(i.price * i.qty)}`))),
    h('p', {}, `Subtotal ${money(o.subtotal)} · Delivery ${money(o.deliveryFee)} · Service fee ${money(o.serviceFee)}`),
    h('p', {}, h('strong', {}, `Total ${money(o.total)}`)),
    cancelArea,
  );
}
