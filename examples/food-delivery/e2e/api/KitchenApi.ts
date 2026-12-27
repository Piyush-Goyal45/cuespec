/** API objects for the kitchen. Call them on a ForkfulApi acting as the restaurant. */
import type { ForkfulApi } from './ForkfulApi';

export class KitchenApi {
  constructor(private readonly api: ForkfulApi) {}

  /** = Orders → Incoming → the order → prep time → Accept. */
  async accept(number: string, prepMinutes: 10 | 20 | 30 | 45): Promise<void> {
    await this.api.call('acceptOrder', { number, prepMinutes });
  }

  /** = Orders → Preparing → the order → Ready for pickup. */
  async markReady(number: string): Promise<void> {
    await this.api.call('markReady', { number });
  }
}
