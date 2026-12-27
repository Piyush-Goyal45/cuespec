/** API objects for restaurants: applying, the admin's answer, the menu. Each method names the screen action it replaces. */
import type { FieldValue } from '../helpers/types';
import type { ForkfulApi, SessionId } from './ForkfulApi';

export class RestaurantsApi {
  constructor(private readonly api: ForkfulApi) {}

  /** = Partner with us → the five steps → Submit application. Returns the new owner's session. */
  async apply(values: Readonly<Record<string, FieldValue>>): Promise<SessionId> {
    const form: Record<string, string | number> = {};
    for (const [field, v] of Object.entries(values)) {
      if (v.type === 'text') form[field] = v.text;
      else if (v.type === 'file') Object.assign(form, { [field]: v.name, [`${field}Bytes`]: v.bytes });
      else throw new Error(`API setup: the application takes text and files, not ${v.type} (${field})`);
    }
    return (await this.api.call<{ userId: string }>('applyRestaurant', form)).userId;
  }

  /** = Partners → Review queue → the restaurant → Approve. Call it on a client acting as the admin. */
  async approve(name: string): Promise<void> {
    const partners = await this.api.call<{ id: string; name: string }[]>('adminPartners');
    const hit = partners.find((p) => p.name === name);
    if (!hit) throw new Error(`API setup: "${name}" is not among the partners`);
    await this.api.call('reviewRestaurant', { id: hit.id, decision: 'approve' });
  }

  /** = Menu → Add dish → Save dish. Call it on a client acting as the restaurant. */
  async addDish(dish: { name: string; price: string; category: string }): Promise<void> {
    await this.api.call('addDish', { ...dish, description: '', allergens: '', photoBytes: 0 });
  }

  /** = Menu → Publish menu. */
  async publishMenu(): Promise<void> {
    await this.api.call('publishMenu');
  }
}
