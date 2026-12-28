// Restaurant screens: the five-step "Partner with us" application, the restaurant's status page, the menu, and
// orders (Incoming → Preparing → Ready → History).

import { call, session } from '../client/api';
import { APPLICATION_STEPS, STATES, money } from '../domain/rules';
import { banner, field, h, loading, select, showFieldErrors, value } from '../ui/dom';
import { picture } from '../ui/pictures';
import { navigate } from '../ui/router';

const STATE_OPTIONS: [string, string][] = [['', 'Choose…'], ...Object.entries(STATES).map(([k, v]) => [k, v] as [string, string])];

// ---------------------------------------------------------------------------------------------------------------
// the application wizard

export function partner(): Node {
  const alert = banner();
  let step = 0;
  let licenceBytes = 0;
  const steps: HTMLElement[] = [
    h(
      'fieldset',
      {},
      h('legend', {}, 'Business'),
      field({ id: 'businessName', label: 'Business name' }),
      field({ id: 'ownerName', label: 'Your name' }),
      field({ id: 'email', label: 'Email', type: 'email' }),
      field({ id: 'password', label: 'Password', type: 'password', hint: 'At least 8 characters, with a number.' }),
      field({ id: 'phone', label: 'Business phone', type: 'tel' }),
      h('div', { class: 'row' }, field({ id: 'opens', label: 'Opens at', type: 'time', value: '10:00' }), field({ id: 'closes', label: 'Closes at', type: 'time', value: '22:00' })),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, 'Address'),
      field({ id: 'street', label: 'Street address' }),
      field({ id: 'city', label: 'City' }),
      field({ id: 'state', label: 'State', input: select('state', STATE_OPTIONS) }),
      field({ id: 'zip', label: 'ZIP code' }),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, 'Food licence'),
      field({ id: 'licenceNumber', label: 'Food licence number', hint: 'As printed on your licence, e.g. FL-123456.' }),
      field({
        id: 'licenceFile',
        label: 'Licence document',
        input: h('input', {
          id: 'licenceFile',
          type: 'file',
          accept: '.pdf,image/*',
          onchange: (e: Event) => {
            licenceBytes = (e.target as HTMLInputElement).files?.[0]?.size ?? 0;
          },
        }),
      }),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, 'Bank details'),
      field({ id: 'routingNumber', label: 'Routing number' }),
      field({ id: 'accountNumber', label: 'Account number' }),
      field({ id: 'billingAddress', label: 'Billing address' }),
    ),
    h('fieldset', {}, h('legend', {}, 'Review'), h('p', {}, 'Check your details, then submit. We check your licence with the licence registry straight away.'), h('div', { class: 'summary' })),
  ];
  const progress = h('ol', { class: 'steps', 'aria-label': 'Application steps' });
  const back = h('button', { type: 'button', class: 'secondary', onclick: () => go(step - 1) }, 'Back');
  const next = h('button', { type: 'button', onclick: () => go(step + 1) }, 'Continue');
  const submitBtn = h('button', { type: 'submit' }, 'Submit application');
  const form = h('form', { novalidate: true, onsubmit: (e: Event) => void submit(e) }, alert, progress, steps, h('div', { class: 'actions' }, back, next, submitBtn));

  function readForm() {
    const file = (form.querySelector('#licenceFile') as HTMLInputElement).files?.[0];
    return {
      businessName: value(form, 'businessName'),
      ownerName: value(form, 'ownerName'),
      email: value(form, 'email'),
      password: value(form, 'password'),
      phone: value(form, 'phone'),
      opens: value(form, 'opens'),
      closes: value(form, 'closes'),
      street: value(form, 'street'),
      city: value(form, 'city'),
      state: value(form, 'state'),
      zip: value(form, 'zip'),
      licenceNumber: value(form, 'licenceNumber'),
      licenceFile: file?.name ?? '',
      licenceFileBytes: licenceBytes,
      routingNumber: value(form, 'routingNumber'),
      accountNumber: value(form, 'accountNumber'),
      billingAddress: value(form, 'billingAddress'),
    };
  }

  function go(n: number): void {
    step = Math.max(0, Math.min(APPLICATION_STEPS.length - 1, n));
    steps.forEach((s, i) => (s.hidden = i !== step));
    progress.replaceChildren(
      ...APPLICATION_STEPS.map((name, i) => h('li', { 'aria-current': i === step ? 'step' : undefined }, `${i + 1}. ${name}`)),
    );
    back.hidden = step === 0;
    next.hidden = step === APPLICATION_STEPS.length - 1;
    submitBtn.hidden = step !== APPLICATION_STEPS.length - 1;
    if (step === APPLICATION_STEPS.length - 1) {
      const a = readForm();
      steps[step].querySelector('.summary')!.replaceChildren(
        h('dl', {}, ...Object.entries({ Business: a.businessName, Owner: a.ownerName, Email: a.email, Address: `${a.street}, ${a.city}, ${a.state} ${a.zip}`, Licence: a.licenceNumber }).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v || '—')])),
      );
    }
  }

  async function submit(e: Event): Promise<void> {
    e.preventDefault();
    alert.show();
    const r = await call('applyRestaurant', readForm());
    if (r.ok) {
      session.set(r.value.userId);
      return navigate('/restaurant');
    }
    showFieldErrors(form, r.fields);
    alert.show(r.banner ?? (r.fields ? 'Please fix the highlighted fields.' : undefined));
    if (r.step !== undefined) go(r.step); // jump to the first step with a problem
  }

  go(0);
  return h('section', { class: 'narrow' }, h('h1', {}, 'Partner with us'), h('p', { class: 'muted' }, 'Five short steps: business, address, food licence, bank details, review.'), form);
}

// ---------------------------------------------------------------------------------------------------------------
// status page

export async function restaurantHome(): Promise<Node> {
  const r = await call('myRestaurant');
  if (!r.ok) return h('p', { role: 'alert' }, r.banner ?? '');
  const x = r.value;
  const status: Record<string, string> = {
    approved: "You're live! Add your menu.",
    'under-review': "Under review — we'll email you within 2 working days",
    rejected: 'Your application was not approved',
    resubmitted: 'Resubmitted — under review',
  };
  const alert = banner();
  const resubmit =
    x.status === 'rejected'
      ? h(
          'form',
          {
            onsubmit: async (e: Event) => {
              e.preventDefault();
              const res = await call('resubmitApplication', { licenceNumber: value(resubmit!, 'licenceNumber') });
              if (res.ok) return navigate('/restaurant', true);
              showFieldErrors(resubmit!, res.fields);
              alert.show(res.banner);
            },
          },
          alert,
          h('h2', {}, 'Fix and resubmit'),
          field({ id: 'licenceNumber', label: 'Food licence number', value: x.licenceNumber }),
          h('button', { type: 'submit' }, 'Resubmit application'),
        )
      : null;
  return h(
    'section',
    {},
    h('h1', {}, x.businessName),
    h('p', { class: `status ${x.status}`, 'aria-label': 'Application status' }, status[x.status]),
    x.status === 'rejected' && x.rejectReason ? h('p', {}, 'Reason: ', h('strong', {}, x.rejectReason)) : null,
    x.status === 'approved'
      ? h('p', {}, h('a', { href: '/restaurant/menu', class: 'button' }, 'Go to your menu'), ' ', h('a', { href: '/restaurant/orders' }, 'See orders'))
      : h('p', { class: 'muted' }, 'Your menu unlocks once your restaurant is approved.'),
    resubmit,
    h('h2', {}, 'History'),
    h('ul', { class: 'list', 'aria-label': 'Application history' }, x.history.map((e) => h('li', {}, e.text, h('span', { class: 'muted' }, ` · ${new Date(e.at).toLocaleString()}`)))),
  );
}

// ---------------------------------------------------------------------------------------------------------------
// menu

export async function menu(): Promise<Node> {
  const r = await call('myRestaurant');
  if (!r.ok) return h('p', { role: 'alert' }, r.banner ?? '');
  const x = r.value;
  if (x.status !== 'approved')
    return h('section', {}, h('h1', {}, 'Menu'), h('p', { role: 'alert', class: 'banner' }, 'Your menu unlocks once your restaurant is approved.'));
  const alert = banner();
  const dishCard = (d: (typeof x.dishes)[number]) =>
    h(
      'article',
      { class: 'dish', 'aria-label': d.name },
      picture(d.name),
      h('h3', {}, d.name),
      h('p', {}, `${money(d.price)} · ${d.category}`),
      d.soldOut ? h('span', { class: 'tag' }, 'Sold out') : null,
      d.live
        ? h('label', { class: 'check' },
            h('input', {
              type: 'checkbox',
              checked: d.soldOut,
              onchange: async (e: Event) => {
                await call('setSoldOut', { dishId: d.id, soldOut: (e.target as HTMLInputElement).checked });
                navigate('/restaurant/menu', true);
              },
            }),
            ' Sold out')
        : null,
    );
  const drafts = x.dishes.filter((d) => !d.live);
  const live = x.dishes.filter((d) => d.live);
  return h(
    'section',
    {},
    h('h1', {}, 'Menu'),
    h('p', { class: 'status', 'aria-label': 'Menu status' }, x.menuLive ? 'Live' : 'Not live'),
    alert,
    h('div', { class: 'actions' },
      h('a', { href: '/restaurant/menu/new', class: 'button' }, 'Add dish'),
      h('button', {
        type: 'button',
        class: 'secondary',
        onclick: async () => {
          const res = await call('publishMenu');
          if (res.ok) return navigate('/restaurant/menu', true);
          alert.show(res.banner);
        },
      }, 'Publish menu'),
    ),
    h('h2', {}, 'Draft dishes'),
    h('div', { class: 'grid', 'aria-label': 'Draft dishes', role: 'region' }, drafts.length ? drafts.map(dishCard) : h('p', { class: 'empty' }, 'No draft dishes.')),
    h('h2', {}, 'Live dishes'),
    h('div', { class: 'grid', 'aria-label': 'Live dishes', role: 'region' }, live.length ? live.map(dishCard) : h('p', { class: 'empty' }, 'No live dishes yet.')),
  );
}

export function addDish(): Node {
  const alert = banner();
  let photoBytes = 0;
  const form = h(
    'form',
    { novalidate: true, onsubmit: (e: Event) => void submit(e) },
    alert,
    field({ id: 'name', label: 'Dish name' }),
    field({ id: 'description', label: 'Description', input: h('textarea', { id: 'description', rows: 2 }) }),
    field({ id: 'price', label: 'Price ($)', hint: 'For example 12.50' }),
    field({ id: 'category', label: 'Category', input: select('category', [['', 'Choose…'], ['Starters', 'Starters'], ['Mains', 'Mains'], ['Desserts', 'Desserts'], ['Drinks', 'Drinks']]) }),
    field({
      id: 'photo',
      label: 'Photo (optional)',
      input: h('input', { id: 'photo', type: 'file', accept: 'image/*', onchange: (e: Event) => (photoBytes = (e.target as HTMLInputElement).files?.[0]?.size ?? 0) }),
    }),
    field({ id: 'allergens', label: 'Allergens (optional)' }),
    h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Save dish'), h('a', { href: '/restaurant/menu' }, 'Cancel')),
  );
  async function submit(e: Event): Promise<void> {
    e.preventDefault();
    const r = await call('addDish', {
      name: value(form, 'name'),
      description: value(form, 'description'),
      price: value(form, 'price'),
      category: value(form, 'category'),
      allergens: value(form, 'allergens'),
      photoBytes,
    });
    if (r.ok) return navigate('/restaurant/menu');
    showFieldErrors(form, r.fields);
    alert.show(r.banner);
  }
  return h('section', { class: 'narrow' }, h('h1', {}, 'Add dish'), form);
}

// ---------------------------------------------------------------------------------------------------------------
// orders

const TABS = ['Incoming', 'Preparing', 'Ready', 'History'] as const;

export async function orders(_p: Record<string, string>, q: URLSearchParams): Promise<Node> {
  const tab = (TABS as readonly string[]).includes(q.get('tab') ?? '') ? (q.get('tab') as string) : 'Incoming';
  const list = h('ul', { class: 'list', 'aria-label': `${tab} orders` }, h('li', {}, loading()));
  void (async () => {
    const r = await call('restaurantOrders', { tab });
    if (!r.ok) return list.replaceChildren(h('li', { role: 'alert' }, r.banner ?? ''));
    list.replaceChildren(
      ...(r.value.length
        ? r.value.map((o) =>
            h(
              'li',
              { 'aria-label': `Order ${o.number}` },
              h('a', { href: `/restaurant/orders/${o.number}` }, h('strong', {}, `Order ${o.number}`)),
              h('span', { class: 'status-text' }, ` · ${o.statusText}`),
              h('p', {}, o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')),
              o.note ? h('p', { class: 'muted' }, `Note: ${o.note}`) : null,
              o.courier ? h('p', { class: 'muted' }, `Courier: ${o.courier}`) : null,
            ),
          )
        : [h('li', { class: 'empty' }, 'No orders here yet.')]),
    );
  })();
  return h(
    'section',
    {},
    h('h1', {}, 'Orders'),
    h('div', { role: 'tablist', 'aria-label': 'Order status' },
      TABS.map((t) => h('a', { role: 'tab', href: `/restaurant/orders?tab=${t}`, 'aria-selected': String(t === tab) }, t))),
    list,
  );
}

export async function restaurantOrder(p: Record<string, string>): Promise<Node> {
  const alert = banner();
  const tabs = await Promise.all(TABS.map((t) => call('restaurantOrders', { tab: t })));
  const o = tabs.flatMap((r) => (r.ok ? r.value : [])).find((x) => x.number === p.number);
  if (!o) return h('p', { role: 'alert' }, 'That order could not be found.');
  const back = (tab: string) => navigate(`/restaurant/orders?tab=${tab}`);
  const actions: HTMLElement[] = [];
  if (o.status === 'waiting') {
    const prep = select('prepMinutes', [['10', '10 minutes'], ['20', '20 minutes'], ['30', '30 minutes'], ['45', '45 minutes']], '20');
    const rejectForm = h(
      'form',
      {
        hidden: true,
        onsubmit: async (e: Event) => {
          e.preventDefault();
          const r = await call('rejectOrder', { number: o.number, reason: value(rejectForm, 'reason') });
          if (r.ok) return back('History');
          showFieldErrors(rejectForm, r.fields);
          alert.show(r.banner);
        },
      },
      field({ id: 'reason', label: 'Reason for rejecting', input: h('textarea', { id: 'reason', rows: 2 }) }),
      h('button', { type: 'submit', class: 'danger' }, 'Confirm reject'),
    );
    actions.push(
      field({ id: 'prepMinutes', label: 'Prep time', input: prep }),
      h('div', { class: 'actions' },
        h('button', {
          type: 'button',
          onclick: async () => {
            const r = await call('acceptOrder', { number: o.number, prepMinutes: Number(prep.value) });
            if (r.ok) return back('Preparing');
            alert.show(r.banner);
          },
        }, 'Accept'),
        h('button', { type: 'button', class: 'danger', onclick: () => (rejectForm.hidden = false) }, 'Reject'),
      ),
      rejectForm,
    );
  }
  if (o.status === 'preparing') {
    actions.push(
      h('button', {
        type: 'button',
        onclick: async () => {
          const r = await call('markReady', { number: o.number });
          if (r.ok) return back('Ready');
          alert.show(r.banner);
        },
      }, 'Ready for pickup'),
    );
  }
  return h(
    'section',
    { class: 'narrow' },
    h('h1', {}, `Order ${o.number}`),
    h('p', { class: 'status', 'aria-label': 'Order status' }, o.statusText),
    alert,
    h('ul', { class: 'list', 'aria-label': 'Items' }, o.items.map((i) => h('li', {}, `${i.qty} × ${i.name}`))),
    h('p', {}, 'Note: ', o.note || '—'),
    o.courier ? h('p', {}, `Courier: ${o.courier}`) : null,
    actions,
  );
}
