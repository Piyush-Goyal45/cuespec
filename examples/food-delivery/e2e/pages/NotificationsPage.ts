/** In-app notices (app/src/pages/public.ts, notices()). */
import type { Locator, Page } from '@playwright/test';
import { SiteHeader } from './SiteHeader';

export class NotificationsPage {
  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    await new SiteHeader(this.page).openNotifications();
  }

  get list(): Locator {
    return this.page.getByRole('list', { name: 'Notifications' });
  }

  notice(text: string): Locator {
    return this.list.getByRole('listitem').filter({ hasText: text });
  }
}
