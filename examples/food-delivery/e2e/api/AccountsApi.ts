/** API objects for accounts. Each method replaces one screen action; the UI version is named next to it. */
import type { Login } from '../helpers/types';
import type { ForkfulApi, SessionId } from './ForkfulApi';

export class AccountsApi {
  constructor(private readonly api: ForkfulApi) {}

  /** = Sign in page → email + password → Sign in. Returns the session the browser will be given. */
  async signIn(login: Login): Promise<SessionId> {
    const r = await this.api.call<{ userId: string }>('signIn', { email: login.email, password: login.password });
    return r.userId;
  }

}
