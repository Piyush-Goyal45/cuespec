/** API objects for accounts. Each method replaces one screen action; the UI version is named next to it. */
import type { FieldValue, Login } from '../helpers/types';
import { SetupRefused, type ForkfulApi, type SessionId } from './ForkfulApi';

export class AccountsApi {
  constructor(private readonly api: ForkfulApi) {}

  /** = Sign in page → email + password → Sign in. Returns the session the browser will be given. */
  async signIn(login: Login): Promise<SessionId> {
    const r = await this.api.call<{ userId: string }>('signIn', { email: login.email, password: login.password });
    return r.userId;
  }

  /** Does this saved login still work? false = refused (the site's data was cleared). Anything else that fails throws. */
  async stillWorks(login: Login): Promise<boolean> {
    try {
      await this.signIn(login);
      return true;
    } catch (e) {
      if (e instanceof SetupRefused) return false;
      throw e;
    }
  }

  /** = Sign up → the form → Create account. */
  async signUp(values: Readonly<Record<string, FieldValue>>): Promise<void> {
    await this.api.call('signUp', Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.type === 'text' ? v.text : v.type === 'checkbox' && v.checked])));
  }

  /** = the demo inbox → "Verify your Forkful email" → Verify my email. Returns the session the link signs in. */
  async verifyEmail(login: Login): Promise<SessionId> {
    const emails = await this.api.call<{ link?: { href: string } }[]>('inbox', { to: login.email });
    const user = emails.map((m) => /\/verify\?user=(.+)$/.exec(m.link?.href ?? '')?.[1]).find(Boolean);
    if (!user) throw new Error(`API setup: no verification email for ${login.email}`);
    return (await this.api.call<{ userId: string }>('verifyEmail', { user })).userId;
  }
}
