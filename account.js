// Signing in to Terra Cloud on the website (pricing and thanks pages) and asking its billing
// functions. Plain requests to the same Supabase sign-in the apps use, so the page loads no
// library. The address and key are the public ones the apps carry (package.json terraCloud;
// tests/site-plans.test.mjs compares them). The server decides everything; nothing here is trusted.
export const CLOUD = {
  url: 'https://iolkrvqpwbiwfahfcjcq.supabase.co',
  key: 'sb_publishable_rblk19HUEG-TKNpssPf5bQ_0RrXAplo',
};
// Cloudflare's country for the sanctions check (docs/sanctions-check.md), as the apps ask it.
const PLACE = 'https://live.terraboard.app/place';
const SESSION = 'terra-account';
const FLOW = 'terra-sign-in';
const LOCAL = /^(localhost|127\.0\.0\.1)$/;

// A sandbox round on this computer (docs/billing-sandbox.md): ?server=http://127.0.0.1:54321&key=…
// on a local copy of the site only, never on terraboard.app.
export function cloudFor(page, store) {
  if (!LOCAL.test(page.hostname)) return CLOUD;
  try {
    const asked = page.searchParams;
    if (asked.get('server') && asked.get('key')) {
      const server = new URL(asked.get('server'));
      if (LOCAL.test(server.hostname))
        store.setItem('terra-server', JSON.stringify({ url: server.origin, key: asked.get('key') }));
    }
    const kept = JSON.parse(store.getItem('terra-server') || 'null');
    if (kept && LOCAL.test(new URL(kept.url).hostname)) return kept;
  } catch {}
  return CLOUD;
}

// The only pages a payment may open, so a broken or faked answer can't send anyone elsewhere.
const PAY_HOSTS = new Set([
  'terraboard.app',
  'checkout.stripe.com',
  'billing.stripe.com',
  'customer-portal.paddle.com',
  'sandbox-customer-portal.paddle.com',
]);
export function payAddress(url, local = false) {
  let to = null;
  try {
    to = new URL(String(url));
  } catch {}
  const ours = to && to.protocol === 'https:' && PAY_HOSTS.has(to.hostname) && !to.port;
  const here = to && local && LOCAL.test(to.hostname) && /^https?:$/.test(to.protocol);
  if ((!ours && !here) || to.username || to.password) throw new AccountError('address');
  return to.href;
}

export class AccountError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export class Account {
  // store keeps the sign-in (localStorage), flow a sign-in on its way through Google or Apple
  // (sessionStorage).
  constructor({ cloud = CLOUD, store, flow, fetch: ask = (...a) => globalThis.fetch(...a), now = Date.now }) {
    Object.assign(this, { cloud, store, flow, ask, now });
    this.renewing = null;
    this.session = this.savedSession();
  }
  savedSession() {
    try {
      return JSON.parse(this.store.getItem(SESSION) || 'null');
    } catch {
      return null;
    }
  }
  // Another tab can sign out or switch accounts while a request is in flight.
  // Never apply that response to a different session or overwrite its saved sign-in.
  current(session = this.session) {
    const saved = this.savedSession();
    return session === this.session && session?.access === saved?.access && session?.refresh === saved?.refresh;
  }
  get email() {
    return this.session?.email ?? null;
  }
  keep(answer) {
    if (!answer?.access_token || !answer.refresh_token) throw new AccountError('sign_in_failed');
    this.session = {
      access: answer.access_token,
      refresh: answer.refresh_token,
      until: this.now() + (Number(answer.expires_in) || 1800) * 1000,
      email: answer.user?.email ?? this.session?.email ?? null,
    };
    this.store.setItem(SESSION, JSON.stringify(this.session));
  }
  forget() {
    this.session = null;
    this.store.removeItem(SESSION);
  }

  async post(path, body, token) {
    let res;
    try {
      res = await this.ask(this.cloud.url + path, {
        method: 'POST',
        headers: {
          apikey: this.cloud.key,
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new AccountError('offline');
    }
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  }

  async sendCode(email) {
    const { ok } = await this.post('/auth/v1/otp', { email, create_user: true });
    // One text for every email that didn't go: it never tells whether the address has an account.
    if (!ok) throw new AccountError('code_not_sent');
  }
  async enterCode(email, code) {
    const { ok, status, data } = await this.post('/auth/v1/verify', { type: 'email', email, token: code });
    if (!ok) throw new AccountError(status === 429 ? 'too_many' : 'bad_code');
    this.keep(data);
  }
  // Google or Apple: their page, then back here with ?code=, which only this tab can exchange.
  async providerAddress(provider, back, plan) {
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    this.flow.setItem(FLOW, JSON.stringify({ verifier, plan }));
    const to = new URL(`${this.cloud.url}/auth/v1/authorize`);
    to.search = new URLSearchParams({
      provider,
      redirect_to: back,
      code_challenge: base64url(new Uint8Array(digest)),
      code_challenge_method: 's256',
      ...(provider === 'apple' ? { scopes: 'name email' } : { prompt: 'select_account' }),
    }).toString();
    return to.href;
  }
  // Back from Google or Apple: { plan } that was being chosen (or null). false: not a return.
  async finishProvider(search) {
    const asked = new URLSearchParams(search);
    if (!asked.has('code') && !asked.has('error')) return false;
    let flow = null;
    try {
      flow = JSON.parse(this.flow.getItem(FLOW) || 'null');
    } catch {}
    this.flow.removeItem(FLOW);
    if (asked.has('error'))
      throw new AccountError(asked.get('error') === 'access_denied' ? 'cancelled' : 'sign_in_failed');
    if (!flow?.verifier) throw new AccountError('sign_in_failed');
    const { ok, data } = await this.post('/auth/v1/token?grant_type=pkce', {
      auth_code: asked.get('code'),
      code_verifier: flow.verifier,
    });
    if (!ok) throw new AccountError('sign_in_failed');
    this.keep(data);
    return { plan: flow.plan ?? null };
  }
  async signOut() {
    const token = this.session?.access;
    this.forget();
    if (token) await this.post('/auth/v1/logout?scope=local', {}, token).catch(() => {});
  }

  // A token that is still good for a minute. A refused renewal signs out; a lost connection doesn't.
  async token() {
    if (!this.session || !this.current()) throw new AccountError('sign_in');
    if (this.session.until - this.now() > 60_000) return this.session.access;
    this.renewing ??= this.renew().finally(() => (this.renewing = null));
    await this.renewing;
    return this.session.access;
  }
  async renew() {
    const session = this.session;
    const { ok, status, data } = await this.post('/auth/v1/token?grant_type=refresh_token', {
      refresh_token: this.session.refresh,
    });
    if (!this.current(session)) throw new AccountError('sign_in');
    if (ok) return this.keep(data);
    if (status >= 500 || status === 429) throw new AccountError('provider');
    this.forget();
    throw new AccountError('sign_in');
  }
  async signedIn(path, body) {
    const token = await this.token();
    const session = this.session;
    if (session?.access !== token || !this.current(session)) throw new AccountError('sign_in');
    const told = await this.post(path, body, token);
    if (!this.current(session)) throw new AccountError('sign_in');
    if (told.status === 401) {
      this.forget();
      throw new AccountError('sign_in');
    }
    return told;
  }

  // Is the website selling? Asked without an account. A server without the switch: no.
  async selling() {
    const { ok, data } = await this.post('/rest/v1/rpc/server_info', {});
    return ok && data?.salesWeb === true;
  }
  // What this person has and can buy here; null on a server without plans.
  async offer() {
    const { ok, data } = await this.signedIn('/rest/v1/rpc/billing_offer', { p_platform: 'web' });
    if (!ok && (data?.code === 'PGRST202' || data?.code === '42883')) return null;
    if (!ok) throw new AccountError('provider');
    return data?.available === true ? data : null;
  }
  // Free months and a plan that ended; null on a server without them.
  async planStatus() {
    const { ok, data } = await this.signedIn('/rest/v1/rpc/plan_status', {});
    return ok && data?.available ? data : null;
  }
  async billing(body) {
    const { ok, status, data } = await this.signedIn('/functions/v1/billing', body);
    if (ok) return data ?? {};
    throw new AccountError(data?.error || (status === 404 ? 'not_available' : 'provider'));
  }
  async place() {
    try {
      const res = await this.ask(PLACE, { signal: AbortSignal.timeout(3000) });
      const told = res.ok ? await res.json() : null;
      return typeof told?.place === 'string' && told.place.length <= 200 ? told.place : null;
    } catch {
      return null;
    }
  }
  async checkout(plan, interval) {
    const place = await this.place();
    return (await this.billing({ op: 'checkout', plan, interval, ...(place ? { place } : {}) })).url;
  }
}

// What each refusal says (BillingError in supabase/functions/billing/billing.ts, and the sign-in's own).
const TEXT = {
  offline: 'No connection. Check your internet and try again.',
  sign_in: 'Please sign in again.',
  sign_in_failed: 'Signing in didn’t work. Please try again.',
  cancelled: '',
  too_many: 'Too many tries. Wait a minute, then try again.',
  code_not_sent: 'We couldn’t send the email right now. Try again in a minute, or use Google or Apple.',
  bad_code: 'That code is wrong or too old. Check it, or send a new one.',
  bad_request: 'This plan can’t be chosen.',
  not_available: 'Plans aren’t on sale yet.',
  subscribed: 'You already have a subscription. Use Manage plan above.',
  given: 'You already have this plan or a higher one.',
  paying: 'A payment is being worked on. Wait a minute, then look again.',
  late: 'Your last payment didn’t go through. Fix it first, then change the plan.',
  none: 'There is no subscription to manage here.',
  payment: 'The payment was declined. Nothing was changed.',
  region: 'Plans can’t be bought in your country or region.',
  launch_interval: 'You can’t switch between monthly and yearly during your launch offer.',
  address: 'This payment page can’t be opened. Please write to support@terraboard.app.',
  provider: 'The payment service didn’t answer. Try again in a moment.',
};
export const errorText = (e) => TEXT[e?.code] ?? 'Something went wrong. Try again in a moment.';
