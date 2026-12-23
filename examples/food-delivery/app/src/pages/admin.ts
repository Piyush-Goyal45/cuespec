// Admin screens: partners (review queue / all partners), customers, couriers (invite).

import { call } from '../client/api';
import { banner, field, h, loading, showFieldErrors, value } from '../ui/dom';
import { navigate } from '../ui/router';

const LABEL: Record<string, string> = {
  'under-review': 'Under review',
  resubmitted: 'Resubmitted',
  approved: 'Approved',
  rejected: 'Rejected',
};

export async function partners(_p: Record<string, string>, q: URLSearchParams): Promise<Node> {
  const tab = q.get('tab') === 'all' ? 'all' : 'queue';
  const list = h('ul', { class: 'list', 'aria-label': tab === 'all' ? 'All partners' : 'Review queue' }, h('li', {}, loading()));
  const search = h('input', { id: 'partner-search', type: 'search', 'aria-label': 'Search partners', placeholder: 'Search partners', oninput: () => void show() });
  async function show(): Promise<void> {
    list.replaceChildren(h('li', {}, loading()));
    const r = await call('adminPartners');
    if (!r.ok) return list.replaceChildren(h('li', { role: 'alert' }, r.banner ?? ''));
    const term = search.value.trim().toLowerCase();
    const rows = r.value
      .filter((x) => (tab === 'all' ? true : x.status === 'under-review' || x.status === 'resubmitted'))
      .filter((x) => !term || x.name.toLowerCase().includes(term));
    list.replaceChildren(
      ...(rows.length
        ? rows.map((x) =>
            h('li', { 'aria-label': x.name },
              h('a', { href: `/admin/partners/${x.id}` }, x.name),
              ' · ',
              h('span', { class: 'status-text' }, x.status === 'approved' && x.approvedHow === 'auto' ? 'Approved (auto)' : LABEL[x.status]),
              x.status === 'rejected' && x.rejectReason ? h('span', { class: 'muted' }, ` · ${x.rejectReason}`) : null))
        : [h('li', { class: 'empty' }, tab === 'all' ? 'No partners yet.' : 'Nothing to review.')]),
    );
  }
  void show();
  return h(
    'section',
    {},
    h('h1', {}, 'Partners'),
    h('div', { role: 'tablist', 'aria-label': 'Partners' },
      h('a', { role: 'tab', href: '/admin/partners', 'aria-selected': String(tab === 'queue') }, 'Review queue'),
      h('a', { role: 'tab', href: '/admin/partners?tab=all', 'aria-selected': String(tab === 'all') }, 'All partners')),
    h('div', { class: 'search' }, search),
    list,
  );
}

export async function partner(p: Record<string, string>): Promise<Node> {
  const r = await call('adminPartners');
  const x = r.ok ? r.value.find((y) => y.id === p.id) : undefined;
  if (!x) return h('p', { role: 'alert' }, 'That partner could not be found.');
  const alert = banner();
  const waiting = x.status === 'under-review' || x.status === 'resubmitted';
  const rejectForm = h(
    'form',
    {
      hidden: true,
      novalidate: true,
      onsubmit: async (e: Event) => {
        e.preventDefault();
        const res = await call('reviewRestaurant', { id: x.id, decision: 'reject', reason: value(rejectForm, 'reason') });
        if (res.ok) return navigate('/admin/partners?tab=all');
        showFieldErrors(rejectForm, res.fields);
        alert.show(res.banner);
      },
    },
    field({ id: 'reason', label: 'Reason', input: h('textarea', { id: 'reason', rows: 2 }) }),
    h('button', { type: 'submit', class: 'danger' }, 'Confirm reject'),
  );
  return h(
    'section',
    { class: 'narrow' },
    h('h1', {}, x.name),
    h('p', { class: 'status', 'aria-label': 'Partner status' }, x.status === 'resubmitted' ? 'Resubmitted' : x.status === 'approved' && x.approvedHow === 'auto' ? 'Approved (auto)' : LABEL[x.status]),
    alert,
    h('dl', {}, h('dt', {}, 'Food licence'), h('dd', {}, x.licenceNumber), h('dt', {}, 'Registry says'), h('dd', {}, x.registryReason ?? 'Valid')),
    h('h2', {}, 'History'),
    h('ul', { class: 'list', 'aria-label': 'History' }, x.history.map((e) => h('li', {}, e.text))),
    waiting
      ? h('div', { class: 'actions' },
          h('button', {
            type: 'button',
            onclick: async () => {
              const res = await call('reviewRestaurant', { id: x.id, decision: 'approve' });
              if (res.ok) return navigate('/admin/partners?tab=all');
              alert.show(res.banner);
            },
          }, 'Approve'),
          h('button', { type: 'button', class: 'danger', onclick: () => (rejectForm.hidden = false) }, 'Reject'))
      : null,
    rejectForm,
  );
}

export async function customers(): Promise<Node> {
  const r = await call('adminCustomers');
  const rows = r.ok ? r.value : [];
  return h(
    'section',
    {},
    h('h1', {}, 'Customers'),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Email'), h('th', {}, 'Status'))),
      h('tbody', {}, rows.map((c) => h('tr', {}, h('td', {}, c.name), h('td', {}, c.email), h('td', {}, c.verified ? 'Verified' : 'Not verified'))))),
  );
}

export async function couriers(): Promise<Node> {
  const r = await call('adminCouriers');
  const data = r.ok ? r.value : { invited: [], active: [] };
  const form = h(
    'form',
    {
      novalidate: true,
      onsubmit: async (e: Event) => {
        e.preventDefault();
        const res = await call('inviteCourier', { email: value(form, 'courierEmail') });
        if (res.ok) return navigate('/admin/couriers', true);
        showFieldErrors(form, res.fields ? { courierEmail: res.fields.email } : undefined);
      },
    },
    field({ id: 'courierEmail', label: "Courier's email", type: 'email' }),
    h('button', { type: 'submit' }, 'Invite courier'),
  );
  return h(
    'section',
    {},
    h('h1', {}, 'Couriers'),
    form,
    h('h2', {}, 'Invited'),
    h('ul', { class: 'list', 'aria-label': 'Invited couriers' }, data.invited.length ? data.invited.map((i) => h('li', {}, `${i.email} · Sent`)) : h('li', { class: 'empty' }, 'No open invites.')),
    h('h2', {}, 'Active'),
    h('ul', { class: 'list', 'aria-label': 'Active couriers' }, data.active.length ? data.active.map((c) => h('li', {}, `${c.name} · ${c.email} · ${c.online ? 'Online' : 'Offline'}`)) : h('li', { class: 'empty' }, 'No couriers yet.')),
  );
}
