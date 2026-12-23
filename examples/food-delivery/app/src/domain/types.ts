// The shape of Forkful's data. One `Db` holds everything; the server keeps it in memory (saved to a file),
// the hosted playground keeps it in the visitor's browser. The rules that change it live in actions.ts.

export type Role = 'customer' | 'restaurant' | 'admin' | 'courier';

export interface User {
  id: string;
  role: Role;
  email: string;
  password: string; // a demo app: stored as typed. Never do this in a real product.
  name: string;
  phone: string;
  verified: boolean;
  createdAt: string;
  // courier only
  online?: boolean;
  lastSeen?: string; // the courier's screen checks in while open; a closed screen stops counting as online
  missedOffers?: number;
  earningsToday?: number; // cents
}

export interface Email {
  id: string;
  to: string;
  subject: string;
  body: string;
  link?: { label: string; href: string };
  sentAt: string;
}

export interface Notice {
  id: string;
  userId: string;
  text: string;
  at: string;
}

export type RestaurantStatus = 'under-review' | 'approved' | 'rejected' | 'resubmitted';

export interface RestaurantApplication {
  businessName: string;
  phone: string;
  opens: string; // "09:00"
  closes: string; // "22:00"
  street: string;
  city: string;
  state: string; // two-letter code
  zip: string;
  licenceNumber: string;
  licenceFile: string; // file name of the uploaded licence
  licenceFileBytes: number;
  routingNumber: string;
  accountNumber: string;
  billingAddress: string;
}

export interface Restaurant extends RestaurantApplication {
  id: string;
  ownerId: string;
  slug: string;
  status: RestaurantStatus;
  approvedHow?: 'auto' | 'review';
  registryReason?: string;
  rejectReason?: string;
  history: { at: string; text: string }[];
  menuLive: boolean;
  minimumOrder: number; // cents
}

export interface Dish {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  price: number; // cents
  category: string;
  allergens: string;
  live: boolean;
  soldOut: boolean;
}

export type OrderStatus =
  | 'waiting' // waiting for the restaurant
  | 'preparing'
  | 'ready' // ready, finding a courier
  | 'courier-assigned'
  | 'on-the-way'
  | 'delivered'
  | 'rejected'
  | 'cancelled';

export interface OrderItem {
  dishId: string;
  name: string;
  qty: number;
  price: number; // cents, per item
}

export interface Address {
  street: string;
  apartment: string;
  city: string;
  state: string;
  zip: string;
}

export interface Order {
  id: string;
  number: string; // "FK-1042"
  customerId: string;
  restaurantId: string;
  items: OrderItem[];
  note: string;
  address: Address;
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  total: number;
  status: OrderStatus;
  prepMinutes?: number;
  rejectReason?: string;
  refund?: number;
  kitchenPaid?: number;
  cancelledFrom?: OrderStatus;
  courierId?: string;
  courierArrived?: boolean;
  offeredTo?: string; // courier currently being offered the order
  offeredAt?: string;
  declinedBy: string[];
  deliveryCode: string;
  createdAt: string;
}

export interface Invite {
  id: string;
  email: string;
  token: string;
  status: 'sent' | 'accepted';
  sentAt: string;
}

export interface Db {
  seq: number;
  users: User[];
  emails: Email[];
  notices: Notice[];
  restaurants: Restaurant[];
  dishes: Dish[];
  orders: Order[];
  invites: Invite[];
}

/** What every action returns: data, or the reasons it was refused, in the words the user will read. */
export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; fields?: Record<string, string>; banner?: string; step?: number };

export interface Session {
  userId: string | null;
}
