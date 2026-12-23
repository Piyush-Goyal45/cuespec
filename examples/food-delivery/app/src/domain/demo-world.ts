// A small ready-made world for the HOSTED PLAYGROUND only, so a visitor can click through an order straight away.
// Tests never use this: they build everything through the UI (CueSpec's first principle).

import type { Db, Dish, Restaurant, User } from './types';
import { MINIMUM_ORDER } from './rules';

export function demoWorld(db: Db): Db {
  const at = new Date().toISOString();
  const user = (id: string, role: User['role'], name: string, email: string): User => ({
    id,
    role,
    name,
    email,
    password: 'demo-pass-1',
    phone: '2175550100',
    verified: true,
    createdAt: at,
    ...(role === 'courier' ? { online: false, earningsToday: 0 } : {}),
  });
  db.users.push(
    user('u-sam', 'customer', 'Sam Rivera', 'sam@forkful.test'),
    user('u-thai', 'restaurant', 'Noi Chai', 'noi@thaibasil.test'),
    user('u-bella', 'restaurant', 'Marco Bell', 'marco@bellapizza.test'),
    user('u-alex', 'courier', 'Alex Kim', 'alex@forkful.test'),
    user('u-jo', 'courier', 'Jo Park', 'jo@forkful.test'),
  );
  const restaurant = (id: string, ownerId: string, name: string, slug: string): Restaurant => ({
    id,
    ownerId,
    slug,
    businessName: name,
    phone: '2175550100',
    opens: '10:00',
    closes: '22:00',
    street: '200 Main St',
    city: 'Springfield',
    state: 'IL',
    zip: '62701',
    licenceNumber: 'FL-100200',
    licenceFile: 'licence.pdf',
    licenceFileBytes: 120_000,
    routingNumber: '071000013',
    accountNumber: '12345678',
    billingAddress: '200 Main St, Springfield, IL 62701',
    status: 'approved',
    approvedHow: 'auto',
    history: [{ at, text: 'Application submitted' }],
    menuLive: true,
    minimumOrder: MINIMUM_ORDER,
  });
  db.restaurants.push(
    restaurant('r-thai', 'u-thai', 'Thai Basil', 'thai-basil'),
    restaurant('r-bella', 'u-bella', 'Bella Pizza', 'bella-pizza'),
  );
  const dish = (id: string, restaurantId: string, name: string, price: number, category: string, description: string): Dish => ({
    id,
    restaurantId,
    name,
    price,
    category,
    description,
    allergens: '',
    live: true,
    soldOut: false,
  });
  db.dishes.push(
    dish('d-1', 'r-thai', 'Pad Thai', 1250, 'Mains', 'Rice noodles, tamarind, peanuts'),
    dish('d-2', 'r-thai', 'Spring rolls', 600, 'Starters', 'Four crispy vegetable rolls'),
    dish('d-3', 'r-thai', 'Green curry', 1400, 'Mains', 'Coconut, Thai basil, jasmine rice'),
    dish('d-4', 'r-bella', 'Margherita', 1300, 'Mains', 'Tomato, mozzarella, basil'),
    dish('d-5', 'r-bella', 'Tiramisu', 700, 'Desserts', 'Made this morning'),
  );
  return db;
}
