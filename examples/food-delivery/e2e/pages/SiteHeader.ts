/**
 * The header on every screen: role-specific links, the cart count, notifications, who is signed in.
 * Read from app/src/ui/layout.ts (header()). Methods are user actions; assertions live in the specs.
 */
import type { Locator, Page } from '@playwright/test';

export class SiteHeader {
  private readonly nav: Locator;

  constructor(private readonly page: Page) {
    this.nav = page.getByRole('navigation', { name: 'Main' });
  }

  /** A link in the header, by its exact text ("My orders", "Menu", "Partners", …). */
  link(name: string): Locator {
    return this.nav.getByRole('link', { name, exact: true });
  }

  /**
   * Click a link in the header and wait until the page has really been drawn again. The old one stays on the screen until the
   * new one has its data, and when both look the same (you open the page you are already on) a test would type into a form that
   * is about to be replaced. It happened: a resubmitted application went out with the old licence number.
   */
  async open(name: string): Promise<void> {
    const old = await this.page.evaluateHandle(() => document.querySelector('main')?.firstElementChild ?? null);
    await this.link(name).click();
    await this.page.waitForFunction((el) => !el?.isConnected, old);
  }

  /** The first name shown after sign-in (a span labelled "Signed in as"). */
  get signedInAs(): Locator {
    return this.nav.getByLabel('Signed in as');
  }

  /** The number on the cart button; the one test id in the header, because the number has no label of its own. */
  get cartCount(): Locator {
    return this.page.getByTestId('cart-count');
  }

  /** The cart button: opens the restaurant the cart belongs to. */
  async openCart(): Promise<void> {
    await this.nav.getByRole('link', { name: 'Cart' }).click();
  }

  get notificationsLink(): Locator {
    return this.nav.getByRole('link', { name: /^Notifications \(\d+\)$/ });
  }

  async openNotifications(): Promise<void> {
    await this.notificationsLink.click();
  }

  async signOut(): Promise<void> {
    await this.nav.getByRole('button', { name: 'Sign out' }).click();
  }
}
