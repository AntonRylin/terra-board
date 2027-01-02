// Terra Cloud (Supabase's OAuth server) sends a person here to say which account an AI app gets. What the app
// may do was already asked on the connector's own page, so this page only signs in and answers "approve", and
// only for the connector: any other client is refused, and nobody is sent to any address but its callback.
//
// The request belongs to the first account that opens it and lives 10 minutes, so nothing here may ask for it
// before the person has chosen their account.
export class ConnectError extends Error {
  constructor(code) {
    super(code);
    this.code = code; // old, refused, offline, sign_in, provider
  }
}

const ID = /^[\w-]{8,128}$/;
export const requestId = (search) => {
  const id = new URLSearchParams(search).get('authorization_id') ?? '';
  return ID.test(id) ? id : null;
};

// Only the connector's callback, whatever the answer says.
export function backAddress(url, callback) {
  const to = URL.canParse(String(url)) ? new URL(String(url)) : null;
  const ours = new URL(callback);
  if (!to || to.origin !== ours.origin || to.pathname !== ours.pathname || to.username || to.password) throw new ConnectError('refused');
  return to.href;
}

// account: site/account.js. Answers the address that finishes connecting.
export async function approve({ account, id, client, callback }) {
  if (!client) throw new ConnectError('refused');
  const path = `/auth/v1/oauth/authorizations/${encodeURIComponent(id)}`;
  const ask = async (more, body) => {
    const token = await account.token();
    let response;
    try {
      response = await account.ask(account.cloud.url + path + more, {
        method: body ? 'POST' : 'GET',
        headers: {
          apikey: account.cloud.key,
          authorization: `Bearer ${token}`,
          ...(body && { 'content-type': 'application/json' }),
        },
        ...(body && { body: JSON.stringify(body) }),
      });
    } catch {
      throw new ConnectError('offline');
    }
    if (response.status === 401 || response.status === 403) {
      account.forget();
      throw new ConnectError('sign_in');
    }
    // Used, run out, or opened with another account before.
    if (response.status === 404 || response.status === 400) throw new ConnectError('old');
    const answer = await response.json().catch(() => null);
    if (!response.ok || !answer) throw new ConnectError('provider');
    return answer;
  };
  const asked = await ask('');
  // Connected before: Terra Cloud already said yes.
  if (asked.redirect_url) return backAddress(asked.redirect_url, callback);
  if (asked.client?.id !== client || asked.redirect_uri !== callback) throw new ConnectError('refused');
  return backAddress((await ask('/consent', { action: 'approve' })).redirect_url, callback);
}

// Only accounts that exist: a mistyped address must not connect a new, empty one.
export async function sendCode(account, email) {
  const { ok, status, data } = await account.post('/auth/v1/otp', { email, create_user: false });
  if (ok) return;
  if (status === 429) throw new ConnectError('too_many');
  throw new ConnectError(['otp_disabled', 'user_not_found'].includes(data?.error_code ?? data?.code) ? 'no_account' : 'code_not_sent');
}

// The people who check Terra Board for an AI app's store can't open our emails, so their account signs in
// with a password. Only its address leads there (here as SHA-256, so the page doesn't tell it to everyone);
// whether the password is right is up to Terra Cloud.
const WITH_PASSWORD = ['7cffa08246704aa131bb34bda831d56080987e11282d945a985dc9158b8db832'];
export async function hasPassword(email, known = WITH_PASSWORD) {
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
  return known.includes([...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join(''));
}
export async function enterPassword(account, email, password) {
  const { ok, status, data } = await account.post('/auth/v1/token?grant_type=password', { email, password });
  if (ok) return account.keep(data);
  throw new ConnectError(status === 429 ? 'too_many' : status >= 500 ? 'provider' : 'bad_password');
}

const TEXT = {
  bad_password: 'That password is wrong. Check it and try again.',
  old: 'This page is no longer valid. Go back to the app and connect Terra Board again.',
  refused: 'This app can’t connect to Terra Board. Nothing was shared.',
  offline: 'No connection. Check your internet and try again.',
  provider: 'Terra Cloud didn’t answer. Try again in a moment.',
  no_account: 'There’s no Terra Board account with this email. Check it, or make an account in Terra Board first.',
};
// null: the website's own words fit (site/account.js).
export const connectText = (error) => TEXT[error?.code] ?? null;
export const isOver = (error) => ['old', 'refused'].includes(error?.code);
