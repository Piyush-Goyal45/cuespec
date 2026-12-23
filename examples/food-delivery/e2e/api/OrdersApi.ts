/** API objects for ordering. Call them on a ForkfulApi acting as the customer. */
import type { ForkfulApi } from './ForkfulApi';

export interface Address {
  street: string;
  apartment: string;
  city: string;
  state: string;
  zip: string;
}

export class OrdersApi {
  constructor(private readonly api: ForkfulApi) {}

  /** = the home page's search box → the result. Returns the restaurant's slug (its address on the site). */
  async findRestaurant(name: string): Promise<string> {
    const results = await this.api.call<{ name: string; slug: string }[]>('searchRestaurants', { query: name });
    const hit = results.find((r) => r.name === name);
    if (!hit) throw new Error(`API setup: "${name}" is not found in search (is its menu live?)`);
    return hit.slug;
  }

  /** The dish ids on a restaurant's page (what the customer sees before pressing "Add"). */
  async dishIds(slug: string): Promise<Record<string, string>> {
    const page = await this.api.call<{ dishes: { id: string; name: string }[] }>('restaurantPage', { slug });
    return Object.fromEntries(page.dishes.map((d) => [d.name, d.id]));
  }

  /** = restaurant page → Add … → Checkout → address → card → Pay. Returns the order number and total (cents). */
  async placeOrder(order: {
    slug: string;
    items: { dishId: string; qty: number }[];
    note: string;
    address: Address;
    card: { number: string; expiry: string; cvc: string };
  }): Promise<{ number: string; total: number }> {
    return this.api.call('placeOrder', order);
  }
}
