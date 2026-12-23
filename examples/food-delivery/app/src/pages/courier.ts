// Courier screens, in the browser for this demo (the real Forkful courier app is a phone app: see the Courier App
// canvas). Join from an invite, go online, take an offer, pick up, deliver with the customer's code.

import { call, session } from '../client/api';
import { COURIER_PAYOUT, money } from '../domain/rules';
import { banner, field, h, showFieldErrors, value } from '../ui/dom';
import { navigate, resolve } from '../ui/router';

export async function join(_p: Record<string, string>, q: URLSearchParams): Promise<Node> {
  const token = q.get('token') ?? '';
  const invite = await call('courierInvite', { token });
  if (!invite.ok) return h('section', { class: 'narrow' }, h('h1', {}, 'Join Forkful'), h('p', { role: 'alert' }, invite.banner ?? ''));
  const alert = banner();
  const form = h(
    'form',
    {
      novalidate: true,
      onsubmit: async (e: Event) => {
        e.preventDefault();
        const r = await call('joinAsCourier', { token, name: value(form, 'name'), password: value(form, 'password') });
        if (!r.ok) {
          showFieldErrors(form, r.fields);
          return alert.show(r.banner);
        }
        session.set(r.value.userId);
        navigate('/courier');
      },
    },
    alert,
    h('p', {}, 'Joining as ', h('strong', {}, invite.value.email)),
    field({ id: 'name', label: 'Your name' }),
    field({ id: 'password', label: 'Create a password', type: 'password', hint: 'At least 8 characters, with a number.' }),
    h('button', { type: 'submit' }, 'Join Forkful'),
  );
  return h('section', { class: 'narrow' }, h('h1', {}, 'Deliver with Forkful'), form);
}

let poll: number | undefined;

export async function courierHome(): Promise<Node> {
  window.clearTimeout(poll);
  const r = await call('courierHome');
  if (!r.ok) return h('p', { role: 'alert' }, r.banner ?? '');
  const x = r.value;
  const alert = banner();

  const toggle = h('input', {
    id: 'online',
    type: 'checkbox',
    role: 'switch',
    checked: x.online,
    disabled: !!x.job,
    onchange: async (e: Event) => {
      await call('setOnline', { online: (e.target as HTMLInputElement).checked });
      resolve();
    },
  });

  let main: Node;
  if (x.job) {
    main = jobPanel(x.job, alert);
  } else if (x.offer) {
    main = h(
      'section',
      { class: 'offer', 'aria-label': 'Delivery offer' },
      h('h2', {}, 'New delivery offer'),
      h('p', {}, h('strong', {}, x.offer.restaurant), ` · ${x.offer.distance}`),
      h('p', { class: 'big' }, money(x.offer.payout)),
      h('p', { class: 'muted' }, `${x.offer.secondsLeft} s to answer`),
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: async () => { const res = await call('answerOffer', { number: x.offer!.number, accept: true }); if (!res.ok) alert.show(res.banner); else resolve(); } }, 'Accept'),
        h('button', { type: 'button', class: 'secondary', onclick: async () => { await call('answerOffer', { number: x.offer!.number, accept: false }); resolve(); } }, 'Decline')),
    );
  } else {
    main = h('p', { class: 'muted' }, x.online ? 'New offers appear here.' : 'Go online to get delivery offers.');
  }
  // While online and not busy with a form, check in every few seconds: new offers appear, and Forkful knows
  // this screen is still open (a closed screen stops counting as online after 20 s).
  if (x.online && !x.job) poll = window.setTimeout(() => location.pathname === '/courier' && resolve(), 3000);

  return h(
    'section',
    {},
    h('h1', {}, 'Deliveries'),
    h('div', { class: 'bar', role: 'status', 'aria-label': 'Courier status' },
      h('label', { class: 'check' }, toggle, ' Go online'),
      h('span', {}, x.online ? 'Online — waiting for offers' : "You're offline")),
    alert,
    main,
    x.missedOffers ? h('p', { class: 'muted' }, `Missed offers today: ${x.missedOffers}`) : null,
    h('p', {}, "Today's earnings: ", h('strong', { 'data-testid': 'earnings-today' }, money(x.earningsToday))),
    h('h2', {}, 'Completed'),
    h('ul', { class: 'list', 'aria-label': 'Completed deliveries' }, x.completed.length ? x.completed.map((c) => h('li', {}, `Order ${c.number} · ${c.restaurant}`)) : h('li', { class: 'empty' }, 'None yet today.')),
  );
}

type Job = { number: string; status: string; arrived: boolean; restaurant: string; restaurantAddress: string; address: { street: string; city: string; zip: string } };

function jobPanel(job: Job, alert: ReturnType<typeof banner>): HTMLElement {
  if (job.status === 'courier-assigned' && !job.arrived) {
    return h('section', { 'aria-label': 'Current delivery' },
      h('h2', {}, `Head to ${job.restaurant}`),
      h('p', {}, job.restaurantAddress),
      h('p', {}, `Order ${job.number}`),
      h('button', { type: 'button', onclick: async () => { const r = await call('courierArrived', { number: job.number }); if (!r.ok) alert.show(r.banner); else resolve(); } }, "I've arrived"));
  }
  if (job.status === 'courier-assigned') {
    let photo = '';
    const form: HTMLFormElement = h(
      'form',
      {
        novalidate: true,
        'aria-label': 'Pickup checklist',
        onsubmit: async (e: Event) => {
          e.preventDefault();
          const r = await call('confirmPickup', { number: job.number, bagNumber: value(form, 'bagNumber'), photo });
          if (r.ok) return resolve();
          showFieldErrors(form, r.fields);
          alert.show(r.banner);
        },
      },
      h('h2', {}, 'Pickup checklist'),
      h('p', {}, `Match the number on the bag with order ${job.number}.`),
      field({ id: 'bagNumber', label: 'Order number on the bag' }),
      field({ id: 'photo', label: 'Photo of the sealed bag', input: h('input', { id: 'photo', type: 'file', accept: 'image/*', onchange: (e: Event) => (photo = (e.target as HTMLInputElement).files?.[0]?.name ?? '') }) }),
      h('button', { type: 'submit' }, 'Confirm pickup'),
    );
    return form;
  }
  const form: HTMLFormElement = h(
    'form',
    {
      novalidate: true,
      'aria-label': 'Deliver the order',
      onsubmit: async (e: Event) => {
        e.preventDefault();
        const r = await call('confirmDelivery', { number: job.number, code: value(form, 'code') });
        if (r.ok) return resolve();
        showFieldErrors(form, r.fields);
        alert.show(r.banner);
      },
    },
    h('h2', {}, 'On the way'),
    h('p', {}, `${job.address.street}, ${job.address.city} ${job.address.zip}`),
    field({ id: 'code', label: 'Delivery code', hint: 'Ask the customer for the 4-digit code in their app.' }),
    h('button', { type: 'submit' }, 'Confirm delivery'),
    h('p', { class: 'muted' }, `You earn ${money(COURIER_PAYOUT)} for this delivery.`),
  );
  return form;
}
