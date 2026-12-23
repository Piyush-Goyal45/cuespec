// Every change and every read the Forkful site can make. Each action gets the whole database, who is asking, and
// its arguments, and returns a Result. The same functions run on the local server (tests, `npm run dev`) and in
// the visitor's browser (the hosted playground), so the two can never disagree.

import type {
  Address,
  Db,
  Dish,
  Order,
  OrderStatus,
  Restaurant,
  RestaurantApplication,
  Result,
  Role,
  Session,
  User,
} from './types';
import {
  COURIER_PAYOUT,
  DELIVERY_FEE,
  MINIMUM_ORDER,
  SERVICE_FEE,
  askLicenceRegistry,
  chargeCard,
  checkAddress,
  checkApplication,
  checkDeliveryCode,
  checkDish,
  checkSignUp,
  money,
} from './rules';

export const ADMIN_EMAIL = 'admin@forkful.test';

export function emptyDb(adminPassword: string): Db {
  return {
    seq: 1000,
    users: [
      {
        id: 'u-admin',
        role: 'admin',
        email: ADMIN_EMAIL,
        password: adminPassword,
        name: 'Forkful Admin',
        phone: '',
        verified: true,
        createdAt: new Date().toISOString(),
      },
    ],
    emails: [],
    notices: [],
    restaurants: [],
    dishes: [],
    orders: [],
    invites: [],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// helpers

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const refuse = (banner: string): Result<never> => ({ ok: false, banner });
const fieldErrors = (fields: Record<string, string>, step?: number): Result<never> => ({ ok: false, fields, step });
const now = (): string => new Date().toISOString();
const nextId = (db: Db, prefix: string): string => `${prefix}-${(db.seq += 1)}`;
const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;
const slugify = (s: string): string =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'restaurant';

function me(db: Db, s: Session): User | undefined {
  return db.users.find((u) => u.id === s.userId);
}

function need(db: Db, s: Session, role: Role): User {
  const user = me(db, s);
  if (!user || user.role !== role) throw new Refusal('Please sign in again.');
  return user;
}

/** Thrown inside an action to refuse with a clean, user-facing banner. */
export class Refusal extends Error {}

function sendEmail(db: Db, to: string, subject: string, body: string, link?: { label: string; href: string }): void {
  db.emails.push({ id: nextId(db, 'm'), to: to.toLowerCase(), subject, body, link, sentAt: now() });
}

function notify(db: Db, userId: string, text: string): void {
  db.notices.push({ id: nextId(db, 'n'), userId, text, at: now() });
}

function ownRestaurant(db: Db, s: Session): Restaurant {
  const user = need(db, s, 'restaurant');
  const r = db.restaurants.find((x) => x.ownerId === user.id);
  if (!r) throw new Refusal('No restaurant found for this account.');
  return r;
}

function ownOrder(db: Db, s: Session, number: string, role: Role): Order {
  const user = need(db, s, role);
  const order = db.orders.find((o) => o.number === number);
  const mine =
    order &&
    ((role === 'customer' && order.customerId === user.id) ||
      (role === 'restaurant' && db.restaurants.find((r) => r.id === order.restaurantId)?.ownerId === user.id) ||
      (role === 'courier' && (order.courierId === user.id || order.offeredTo === user.id)));
  if (!order || !mine) throw new Refusal('That order could not be found.');
  return order;
}

export const OFFER_SECONDS = 60;
const PRESENCE_SECONDS = 20;
const ageSeconds = (iso?: string): number => (iso ? (Date.now() - Date.parse(iso)) / 1000 : Infinity);
const present = (u: User): boolean => !!u.online && ageSeconds(u.lastSeen) <= PRESENCE_SECONDS;

/** Offers that ran out (60 s) or whose courier left move on to the next courier. */
function expireOffers(db: Db): void {
  for (const o of db.orders) {
    if (o.status !== 'ready' || !o.offeredTo) continue;
    const courier = db.users.find((u) => u.id === o.offeredTo);
    if (ageSeconds(o.offeredAt) > OFFER_SECONDS || !courier || !present(courier)) {
      if (courier && ageSeconds(o.offeredAt) > OFFER_SECONDS) courier.missedOffers = (courier.missedOffers ?? 0) + 1;
      o.declinedBy.push(o.offeredTo);
      o.offeredTo = undefined;
      offerToNextCourier(db, o);
    }
  }
  offerWaitingOrders(db);
}

/** Offer a ready order to the next online courier who hasn't declined it. */
function offerToNextCourier(db: Db, order: Order): void {
  const busy = new Set(
    db.orders
      .filter((o) => o.courierId && ['courier-assigned', 'on-the-way'].includes(o.status))
      .map((o) => o.courierId),
  );
  const offering = new Set(db.orders.filter((o) => o.offeredTo && o.id !== order.id).map((o) => o.offeredTo));
  const next = db.users.find(
    (u) =>
      u.role === 'courier' &&
      present(u) &&
      !busy.has(u.id) &&
      !offering.has(u.id) &&
      !order.declinedBy.includes(u.id),
  );
  order.offeredTo = next?.id;
  order.offeredAt = next ? now() : undefined;
}

function offerWaitingOrders(db: Db): void {
  for (const o of db.orders) if (o.status === 'ready' && !o.offeredTo && !o.courierId) offerToNextCourier(db, o);
}

/** What the customer reads for each order status (the exact words the flows assert). */
export function customerStatus(db: Db, o: Order): string {
  switch (o.status) {
    case 'waiting':
      return 'Waiting for the restaurant';
    case 'preparing':
      return `Preparing — ready in about ${o.prepMinutes} min`;
    case 'ready':
      return 'Ready — finding a courier';
    case 'courier-assigned': {
      const courier = db.users.find((u) => u.id === o.courierId);
      return `Courier on the way to the restaurant — ${firstName(courier?.name ?? 'your courier')}`;
    }
    case 'on-the-way':
      return 'On the way';
    case 'delivered':
      return 'Delivered';
    case 'rejected':
      return 'Rejected';
    case 'cancelled':
      return 'Cancelled';
  }
}

const RESTAURANT_TAB: Record<OrderStatus, string> = {
  waiting: 'Incoming',
  preparing: 'Preparing',
  ready: 'Ready',
  'courier-assigned': 'Ready',
  'on-the-way': 'History',
  delivered: 'History',
  rejected: 'History',
  cancelled: 'History',
};

function restaurantStatus(o: Order): string {
  switch (o.status) {
    case 'waiting':
      return 'New';
    case 'preparing':
      return `Preparing (${o.prepMinutes} min)`;
    case 'ready':
      return 'Ready — waiting for a courier';
    case 'courier-assigned':
      return o.courierArrived ? 'Courier has arrived' : 'Courier assigned';
    case 'on-the-way':
      return 'Picked up';
    case 'delivered':
      return 'Completed';
    case 'rejected':
      return 'Rejected';
    case 'cancelled':
      return o.kitchenPaid
        ? `Cancelled by customer — kitchen paid ${money(o.kitchenPaid)}`
        : 'Cancelled by customer';
  }
}

const publicOrder = (db: Db, o: Order) => ({
  number: o.number,
  restaurant: db.restaurants.find((r) => r.id === o.restaurantId)?.businessName ?? '',
  items: o.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price })),
  note: o.note,
  subtotal: o.subtotal,
  deliveryFee: o.deliveryFee,
  serviceFee: o.serviceFee,
  total: o.total,
  status: o.status,
  rejectReason: o.rejectReason,
  refund: o.refund,
  createdAt: o.createdAt,
});

// ---------------------------------------------------------------------------------------------------------------
// the actions

export const actions = {
  // ----- session --------------------------------------------------------------------------------------------
  me(db: Db, s: Session) {
    const u = me(db, s);
    if (!u) return ok(null);
    const unread = db.notices.filter((n) => n.userId === u.id).length;
    const restaurant = db.restaurants.find((r) => r.ownerId === u.id);
    return ok({ id: u.id, role: u.role, name: u.name, firstName: firstName(u.name), email: u.email, unread, restaurantStatus: restaurant?.status });
  },

  signIn(db: Db, _s: Session, a: { email: string; password: string }) {
    const u = db.users.find((x) => x.email === a.email.trim().toLowerCase());
    if (!u || u.password !== a.password) return refuse("That email and password don't match.");
    if (u.role === 'customer' && !u.verified) return refuse('Verify your email first — check your inbox.');
    return ok({ userId: u.id, role: u.role });
  },

  // ----- customers ------------------------------------------------------------------------------------------
  signUp(db: Db, _s: Session, a: { name: string; email: string; phone: string; password: string; terms: boolean }) {
    const fields = checkSignUp(a);
    if (Object.keys(fields).length) return fieldErrors(fields);
    const email = a.email.trim().toLowerCase();
    if (db.users.some((u) => u.email === email))
      return refuse('An account with this email already exists. Sign in instead?');
    const user: User = {
      id: nextId(db, 'u'),
      role: 'customer',
      email,
      password: a.password,
      name: a.name.trim(),
      phone: a.phone.replace(/\D/g, ''),
      verified: false,
      createdAt: now(),
    };
    db.users.push(user);
    sendEmail(db, email, 'Verify your Forkful email', `Hi ${firstName(user.name)}, confirm your email to start ordering.`, {
      label: 'Verify my email',
      href: `/verify?user=${user.id}`,
    });
    return ok({ email });
  },

  verifyEmail(db: Db, _s: Session, a: { user: string }) {
    const u = db.users.find((x) => x.id === a.user && x.role === 'customer');
    if (!u) return refuse('This verification link is not valid.');
    if (!u.verified) {
      u.verified = true;
      sendEmail(db, u.email, 'Welcome to Forkful', `Welcome, ${firstName(u.name)}! Your account is ready.`);
    }
    return ok({ userId: u.id });
  },

  // ----- restaurants: applying ------------------------------------------------------------------------------
  applyRestaurant(
    db: Db,
    _s: Session,
    a: RestaurantApplication & { ownerName: string; email: string; password: string },
  ) {
    const owner: Record<string, string> = {};
    if (!a.ownerName.trim()) owner.ownerName = 'Enter your name';
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(a.email.trim())) owner.email = 'Enter a valid email address';
    if (a.password.length < 8) owner.password = 'Use at least 8 characters';
    else if (!/\d/.test(a.password)) owner.password = 'Include at least one number';
    const checked = checkApplication(a);
    const fields = { ...owner, ...checked.fields };
    if (Object.keys(fields).length) return fieldErrors(fields, Object.keys(owner).length ? 0 : checked.step);
    const email = a.email.trim().toLowerCase();
    if (db.users.some((u) => u.email === email))
      return { ok: false as const, fields: { email: 'An account with this email already exists' }, step: 0 };

    const registry = askLicenceRegistry(a.licenceNumber);
    if (registry === 'unreachable')
      return refuse("We couldn't check your licence right now. Please try again in a few minutes.");

    const user: User = {
      id: nextId(db, 'u'),
      role: 'restaurant',
      email,
      password: a.password,
      name: a.ownerName.trim(),
      phone: a.phone.replace(/\D/g, ''),
      verified: true,
      createdAt: now(),
    };
    db.users.push(user);
    const { ownerName: _o, email: _e, password: _p, ...application } = a;
    const restaurant: Restaurant = {
      ...application,
      id: nextId(db, 'r'),
      ownerId: user.id,
      slug: `${slugify(a.businessName)}-${db.seq}`,
      status: registry === 'valid' ? 'approved' : 'under-review',
      approvedHow: registry === 'valid' ? 'auto' : undefined,
      registryReason: registry === 'valid' ? undefined : registry.flagged,
      history: [{ at: now(), text: 'Application submitted' }],
      menuLive: false,
      minimumOrder: MINIMUM_ORDER,
    };
    db.restaurants.push(restaurant);
    return ok({ userId: user.id, status: restaurant.status });
  },

  myRestaurant(db: Db, s: Session) {
    const r = ownRestaurant(db, s);
    const dishes = db.dishes.filter((d) => d.restaurantId === r.id);
    return ok({ ...r, dishes });
  },

  resubmitApplication(db: Db, s: Session, a: { licenceNumber: string }) {
    const r = ownRestaurant(db, s);
    if (r.status !== 'rejected') return refuse('Only a rejected application can be resubmitted.');
    if (!a.licenceNumber.trim()) return fieldErrors({ licenceNumber: 'Enter your food licence number' });
    const before = r.licenceNumber;
    r.licenceNumber = a.licenceNumber.trim();
    r.status = 'resubmitted';
    r.history.push({ at: now(), text: `Resubmitted — licence number changed from ${before} to ${r.licenceNumber}` });
    return ok(null);
  },

  // ----- admin ----------------------------------------------------------------------------------------------
  adminPartners(db: Db, s: Session) {
    need(db, s, 'admin');
    return ok(
      db.restaurants.map((r) => ({
        id: r.id,
        name: r.businessName,
        status: r.status,
        approvedHow: r.approvedHow,
        registryReason: r.registryReason,
        rejectReason: r.rejectReason,
        licenceNumber: r.licenceNumber,
        history: r.history,
      })),
    );
  },

  reviewRestaurant(db: Db, s: Session, a: { id: string; decision: 'approve' | 'reject'; reason?: string }) {
    need(db, s, 'admin');
    const r = db.restaurants.find((x) => x.id === a.id);
    if (!r || !['under-review', 'resubmitted'].includes(r.status)) return refuse('This application is not waiting for review.');
    const owner = db.users.find((u) => u.id === r.ownerId)!;
    if (a.decision === 'reject') {
      if (!a.reason?.trim()) return fieldErrors({ reason: 'Tell the restaurant why.' });
      r.status = 'rejected';
      r.rejectReason = a.reason.trim();
      r.history.push({ at: now(), text: `Rejected: ${r.rejectReason}` });
      const text = `Your application was not approved: ${r.rejectReason}`;
      notify(db, owner.id, text);
      sendEmail(db, owner.email, 'Your Forkful application', text);
    } else {
      r.status = 'approved';
      r.approvedHow = 'review';
      r.history.push({ at: now(), text: 'Approved' });
      notify(db, owner.id, 'Your restaurant is approved');
      sendEmail(db, owner.email, 'Your restaurant is approved', 'You can add your menu now.');
    }
    return ok(null);
  },

  adminCustomers(db: Db, s: Session) {
    need(db, s, 'admin');
    return ok(
      db.users
        .filter((u) => u.role === 'customer')
        .map((u) => ({ name: u.name, email: u.email, verified: u.verified })),
    );
  },

  adminCouriers(db: Db, s: Session) {
    need(db, s, 'admin');
    return ok({
      invited: db.invites.filter((i) => i.status === 'sent').map((i) => ({ email: i.email, sentAt: i.sentAt })),
      active: db.users.filter((u) => u.role === 'courier').map((u) => ({ name: u.name, email: u.email, online: !!u.online })),
    });
  },

  inviteCourier(db: Db, s: Session, a: { email: string }) {
    need(db, s, 'admin');
    const email = a.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) return fieldErrors({ email: 'Enter a valid email address' });
    if (db.users.some((u) => u.email === email) || db.invites.some((i) => i.email === email && i.status === 'sent'))
      return fieldErrors({ email: 'This person already has an account or an invite' });
    const token = nextId(db, 'inv');
    db.invites.push({ id: token, email, token, status: 'sent', sentAt: now() });
    sendEmail(db, email, "You're invited to deliver with Forkful", 'Set your password to start.', {
      label: 'Join as a courier',
      href: `/courier/join?token=${token}`,
    });
    return ok(null);
  },

  // ----- couriers -------------------------------------------------------------------------------------------
  courierInvite(db: Db, _s: Session, a: { token: string }) {
    const inv = db.invites.find((i) => i.token === a.token && i.status === 'sent');
    if (!inv) return refuse('This invite has already been used or is not valid.');
    return ok({ email: inv.email });
  },

  joinAsCourier(db: Db, _s: Session, a: { token: string; name: string; password: string }) {
    const inv = db.invites.find((i) => i.token === a.token && i.status === 'sent');
    if (!inv) return refuse('This invite has already been used or is not valid.');
    const fields: Record<string, string> = {};
    if (!a.name.trim()) fields.name = 'Enter your name';
    if (a.password.length < 8) fields.password = 'Use at least 8 characters';
    else if (!/\d/.test(a.password)) fields.password = 'Include at least one number';
    if (Object.keys(fields).length) return fieldErrors(fields);
    inv.status = 'accepted';
    const user: User = {
      id: nextId(db, 'u'),
      role: 'courier',
      email: inv.email,
      password: a.password,
      name: a.name.trim(),
      phone: '',
      verified: true,
      createdAt: now(),
      online: false,
      earningsToday: 0,
    };
    db.users.push(user);
    return ok({ userId: user.id });
  },

  courierHome(db: Db, s: Session) {
    const c = need(db, s, 'courier');
    c.lastSeen = now();
    expireOffers(db);
    const job = db.orders.find((o) => o.courierId === c.id && ['courier-assigned', 'on-the-way'].includes(o.status));
    const offer = db.orders.find((o) => o.offeredTo === c.id && o.status === 'ready');
    const restaurantOf = (o: Order) => db.restaurants.find((r) => r.id === o.restaurantId)!;
    return ok({
      name: c.name,
      online: !!c.online,
      earningsToday: c.earningsToday ?? 0,
      missedOffers: c.missedOffers ?? 0,
      offer: offer && {
        number: offer.number,
        restaurant: restaurantOf(offer).businessName,
        distance: '1.2 mi',
        payout: COURIER_PAYOUT,
        secondsLeft: Math.max(0, Math.round(OFFER_SECONDS - ageSeconds(offer.offeredAt))),
      },
      job: job && {
        number: job.number,
        status: job.status,
        arrived: !!job.courierArrived,
        restaurant: restaurantOf(job).businessName,
        restaurantAddress: `${restaurantOf(job).street}, ${restaurantOf(job).city}`,
        address: job.address,
      },
      completed: db.orders
        .filter((o) => o.courierId === c.id && o.status === 'delivered')
        .map((o) => ({ number: o.number, restaurant: restaurantOf(o).businessName })),
    });
  },

  setOnline(db: Db, s: Session, a: { online: boolean }) {
    const c = need(db, s, 'courier');
    c.online = a.online;
    c.lastSeen = now();
    if (!a.online) for (const o of db.orders) if (o.offeredTo === c.id) { o.offeredTo = undefined; offerToNextCourier(db, o); }
    offerWaitingOrders(db);
    return ok(null);
  },

  answerOffer(db: Db, s: Session, a: { number: string; accept: boolean }) {
    const c = need(db, s, 'courier');
    const o = db.orders.find((x) => x.number === a.number && x.offeredTo === c.id && x.status === 'ready');
    if (!o) return refuse('This offer is no longer available.');
    o.offeredTo = undefined;
    if (a.accept) {
      o.courierId = c.id;
      o.status = 'courier-assigned';
      notify(db, o.customerId, `${firstName(c.name)} is on the way to the restaurant`);
    } else {
      o.declinedBy.push(c.id);
      offerToNextCourier(db, o);
    }
    return ok(null);
  },

  courierArrived(db: Db, s: Session, a: { number: string }) {
    const o = ownOrder(db, s, a.number, 'courier');
    if (o.status !== 'courier-assigned') return refuse('This order is not waiting for pickup.');
    o.courierArrived = true;
    return ok(null);
  },

  confirmPickup(db: Db, s: Session, a: { number: string; bagNumber: string; photo: string }) {
    const o = ownOrder(db, s, a.number, 'courier');
    if (o.status !== 'courier-assigned' || !o.courierArrived) return refuse('Tap "I\'ve arrived" first.');
    const fields: Record<string, string> = {};
    if (a.bagNumber.trim().toUpperCase() !== o.number) fields.bagNumber = "That's not this order's number";
    if (!a.photo) fields.photo = 'Take a photo of the sealed bag';
    if (Object.keys(fields).length) return fieldErrors(fields);
    o.status = 'on-the-way';
    notify(db, o.customerId, 'Your order is on the way');
    return ok(null);
  },

  confirmDelivery(db: Db, s: Session, a: { number: string; code: string }) {
    const c = need(db, s, 'courier');
    const o = ownOrder(db, s, a.number, 'courier');
    if (o.status !== 'on-the-way') return refuse('This order is not on the way.');
    const problem = checkDeliveryCode(a.code.trim(), o.deliveryCode);
    if (problem) return fieldErrors({ code: problem });
    o.status = 'delivered';
    c.earningsToday = (c.earningsToday ?? 0) + COURIER_PAYOUT;
    notify(db, o.customerId, `Your order ${o.number} was delivered. Rate your order?`);
    return ok({ payout: COURIER_PAYOUT });
  },

  // ----- menu -----------------------------------------------------------------------------------------------
  addDish(
    db: Db,
    s: Session,
    a: { name: string; description: string; price: string; category: string; allergens: string; photoBytes: number },
  ) {
    const r = ownRestaurant(db, s);
    if (r.status !== 'approved') return refuse('Your menu unlocks once your restaurant is approved.');
    const fields = checkDish(a);
    if (Object.keys(fields).length) return fieldErrors(fields);
    const dish: Dish = {
      id: nextId(db, 'd'),
      restaurantId: r.id,
      name: a.name.trim(),
      description: a.description.trim(),
      price: Math.round(Number(a.price) * 100),
      category: a.category,
      allergens: a.allergens.trim(),
      live: false,
      soldOut: false,
    };
    db.dishes.push(dish);
    return ok({ id: dish.id });
  },

  publishMenu(db: Db, s: Session) {
    const r = ownRestaurant(db, s);
    const dishes = db.dishes.filter((d) => d.restaurantId === r.id);
    if (!dishes.length) return refuse('Add at least one dish before publishing.');
    for (const d of dishes) d.live = true;
    r.menuLive = true;
    return ok(null);
  },

  setSoldOut(db: Db, s: Session, a: { dishId: string; soldOut: boolean }) {
    const r = ownRestaurant(db, s);
    const d = db.dishes.find((x) => x.id === a.dishId && x.restaurantId === r.id && x.live);
    if (!d) return refuse('That dish could not be found.');
    d.soldOut = a.soldOut;
    return ok(null);
  },

  // ----- customers: browsing and ordering -------------------------------------------------------------------
  searchRestaurants(db: Db, _s: Session, a: { query: string }) {
    const q = a.query.trim().toLowerCase();
    return ok(
      db.restaurants
        .filter((r) => r.status === 'approved' && r.menuLive)
        .filter((r) => !q || r.businessName.toLowerCase().includes(q))
        .map((r) => ({ name: r.businessName, slug: r.slug, city: r.city })),
    );
  },

  restaurantPage(db: Db, _s: Session, a: { slug: string }) {
    const r = db.restaurants.find((x) => x.slug === a.slug && x.status === 'approved' && x.menuLive);
    if (!r) return refuse('This restaurant is not taking orders.');
    return ok({
      name: r.businessName,
      slug: r.slug,
      minimumOrder: r.minimumOrder,
      dishes: db.dishes
        .filter((d) => d.restaurantId === r.id && d.live)
        .map((d) => ({ id: d.id, name: d.name, description: d.description, price: d.price, category: d.category, soldOut: d.soldOut })),
    });
  },

  quote(db: Db, _s: Session, a: { slug: string; items: { dishId: string; qty: number }[] }) {
    const r = db.restaurants.find((x) => x.slug === a.slug);
    if (!r) return refuse('This restaurant is not taking orders.');
    const lines = a.items
      .map((i) => ({ i, d: db.dishes.find((d) => d.id === i.dishId && d.restaurantId === r.id && d.live) }))
      .filter((x) => x.d && x.i.qty > 0);
    const unavailable = lines.filter((x) => x.d!.soldOut).length;
    const subtotal = lines.reduce((sum, x) => sum + x.d!.price * x.i.qty, 0);
    return ok({
      subtotal,
      unavailable,
      shortBy: Math.max(0, r.minimumOrder - subtotal),
      deliveryFee: DELIVERY_FEE,
      serviceFee: SERVICE_FEE,
      total: subtotal + DELIVERY_FEE + SERVICE_FEE,
    });
  },

  checkAddress(_db: Db, _s: Session, a: Address) {
    const fields = checkAddress(a);
    return Object.keys(fields).length ? fieldErrors(fields) : ok({ deliveryFee: DELIVERY_FEE });
  },

  placeOrder(
    db: Db,
    s: Session,
    a: {
      slug: string;
      items: { dishId: string; qty: number }[];
      note: string;
      address: Address;
      card: { number: string; expiry: string; cvc: string };
    },
  ) {
    const customer = need(db, s, 'customer');
    const r = db.restaurants.find((x) => x.slug === a.slug && x.status === 'approved' && x.menuLive);
    if (!r) return refuse('This restaurant is not taking orders right now.');
    const addressProblems = checkAddress(a.address);
    if (Object.keys(addressProblems).length) return fieldErrors(addressProblems);
    const items = a.items
      .map((i) => ({ i, d: db.dishes.find((d) => d.id === i.dishId && d.restaurantId === r.id && d.live) }))
      .filter((x) => x.d && x.i.qty > 0);
    if (items.some((x) => x.d!.soldOut)) return refuse('One item is no longer available. Remove it to continue.');
    const subtotal = items.reduce((sum, x) => sum + x.d!.price * x.i.qty, 0);
    if (subtotal < r.minimumOrder) return refuse(`Add ${money(r.minimumOrder - subtotal)} more to order.`);
    const charge = chargeCard(a.card);
    if (charge === 'declined') return refuse('Your card was declined. Try another card.');
    if (charge !== 'ok') return refuse(charge);

    const order: Order = {
      id: nextId(db, 'o'),
      number: `FK-${db.seq}`,
      customerId: customer.id,
      restaurantId: r.id,
      items: items.map((x) => ({ dishId: x.d!.id, name: x.d!.name, qty: x.i.qty, price: x.d!.price })),
      note: a.note.trim(),
      address: a.address,
      subtotal,
      deliveryFee: DELIVERY_FEE,
      serviceFee: SERVICE_FEE,
      total: subtotal + DELIVERY_FEE + SERVICE_FEE,
      status: 'waiting',
      declinedBy: [],
      deliveryCode: String(1000 + ((db.seq * 7919) % 9000)),
      createdAt: now(),
    };
    db.orders.push(order);
    return ok({ number: order.number, total: order.total });
  },

  myOrders(db: Db, s: Session) {
    const c = need(db, s, 'customer');
    return ok(
      db.orders
        .filter((o) => o.customerId === c.id)
        .reverse()
        .map((o) => ({ ...publicOrder(db, o), statusText: customerStatus(db, o) })),
    );
  },

  myOrder(db: Db, s: Session, a: { number: string }) {
    const o = ownOrder(db, s, a.number, 'customer');
    const canCancel = o.status === 'waiting' || o.status === 'preparing';
    return ok({
      ...publicOrder(db, o),
      statusText: customerStatus(db, o),
      address: o.address,
      deliveryCode: ['courier-assigned', 'on-the-way'].includes(o.status) ? o.deliveryCode : undefined,
      canCancel,
      cancelRefund: o.status === 'preparing' ? o.deliveryFee + o.serviceFee : o.total,
    });
  },

  cancelOrder(db: Db, s: Session, a: { number: string }) {
    const o = ownOrder(db, s, a.number, 'customer');
    if (o.status === 'waiting') {
      o.refund = o.total;
    } else if (o.status === 'preparing') {
      o.refund = o.deliveryFee + o.serviceFee; // fees only: the food is already being made
      o.kitchenPaid = o.subtotal;
    } else {
      return refuse('Your order is ready and can no longer be cancelled. Contact support.');
    }
    o.cancelledFrom = o.status;
    o.status = 'cancelled';
    return ok({ refund: o.refund });
  },

  // ----- restaurants: orders --------------------------------------------------------------------------------
  restaurantOrders(db: Db, s: Session, a: { tab: string }) {
    const r = ownRestaurant(db, s);
    return ok(
      db.orders
        .filter((o) => o.restaurantId === r.id && RESTAURANT_TAB[o.status] === a.tab)
        .reverse()
        .map((o) => ({ ...publicOrder(db, o), statusText: restaurantStatus(o), courier: db.users.find((u) => u.id === o.courierId)?.name })),
    );
  },

  acceptOrder(db: Db, s: Session, a: { number: string; prepMinutes: number }) {
    const o = ownOrder(db, s, a.number, 'restaurant');
    if (o.status !== 'waiting') return refuse('This order is no longer waiting.');
    if (![10, 20, 30, 45].includes(a.prepMinutes)) return fieldErrors({ prepMinutes: 'Choose a prep time' });
    o.status = 'preparing';
    o.prepMinutes = a.prepMinutes;
    notify(db, o.customerId, `The restaurant accepted your order ${o.number}`);
    return ok(null);
  },

  rejectOrder(db: Db, s: Session, a: { number: string; reason: string }) {
    const o = ownOrder(db, s, a.number, 'restaurant');
    if (o.status !== 'waiting') return refuse('This order is no longer waiting.');
    if (!a.reason.trim()) return fieldErrors({ reason: 'Tell the customer why.' });
    o.status = 'rejected';
    o.rejectReason = a.reason.trim();
    o.refund = o.total;
    notify(db, o.customerId, `Your order ${o.number} was rejected: ${o.rejectReason}`);
    return ok(null);
  },

  markReady(db: Db, s: Session, a: { number: string }) {
    const o = ownOrder(db, s, a.number, 'restaurant');
    if (o.status !== 'preparing') return refuse('Only an order being prepared can be marked ready.');
    o.status = 'ready';
    expireOffers(db);
    if (!o.offeredTo) offerToNextCourier(db, o);
    return ok(null);
  },

  // ----- shared ---------------------------------------------------------------------------------------------
  notices(db: Db, s: Session) {
    const u = me(db, s);
    if (!u) return ok([]);
    return ok(db.notices.filter((n) => n.userId === u.id).reverse());
  },

  /** The demo inbox: every email Forkful sent, newest first (a stand-in for a real mail catcher). */
  inbox(db: Db, _s: Session, a: { to?: string }) {
    const to = a.to?.trim().toLowerCase();
    return ok(db.emails.filter((m) => !to || m.to === to).reverse());
  },
};

export type Actions = typeof actions;
export type ActionName = keyof Actions;

/** Runs one action and turns a thrown Refusal into a clean refusal. Anything else is a real bug. */
export function run(db: Db, session: Session, name: string, args: unknown): Result<unknown> {
  const fn = (actions as Record<string, (db: Db, s: Session, a: unknown) => Result<unknown>>)[name];
  if (!fn) return { ok: false, banner: 'Something is out of date. Reload the page.' };
  try {
    return fn(db, session, args ?? {});
  } catch (e) {
    if (e instanceof Refusal) return { ok: false, banner: e.message };
    throw e;
  }
}

/** Reads don't change the database; the server uses this to decide when to save. */
export const READS = new Set<string>([
  'me',
  'myRestaurant',
  'adminPartners',
  'adminCustomers',
  'adminCouriers',
  'courierInvite',
  'searchRestaurants',
  'restaurantPage',
  'quote',
  'checkAddress',
  'myOrders',
  'myOrder',
  'restaurantOrders',
  'notices',
  'inbox',
]);
