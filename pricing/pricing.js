// The plans page: monthly or yearly, signing in, choosing, changing and managing a plan. Prices
// stand in the page itself; without this script (or before selling starts) it is a plain price list.
import { Account, AccountError, cloudFor, errorText, payAddress } from '../account.js';
import { aMonth, changeText, planButton, planName, PLANS, promoLine, yourPlan } from '../plan-text.js';

const $ = (id) => document.getElementById(id);
const here = new URL(location.href);
const local = /^(localhost|127\.0\.0\.1)$/.test(here.hostname);
const account = new Account({ cloud: cloudFor(here, sessionStorage), store: localStorage, flow: sessionStorage });
let interval = 'month';
let selling = false;
let offer = null;
let status = null;
// Signed in, but the plan couldn't be read: say so instead of showing "Free".
let known = false;
let busy = false;

const note = (text, bad = false) => {
  $('note').textContent = text;
  $('note').classList.toggle('bad', bad);
  $('note').hidden = !text;
};

function draw() {
  for (const b of document.querySelectorAll('[data-period]'))
    b.setAttribute('aria-pressed', String(b.dataset.period === interval));
  const signedIn = !!account.session;
  for (const card of document.querySelectorAll('[data-plan]')) {
    const id = card.dataset.plan;
    const yearly = interval === 'year';
    card.querySelector('.amt').textContent = aMonth(PLANS[id][interval], interval);
    card.querySelector('.per').textContent = yearly
      ? 'Billed yearly, you save 20%. VAT included.'
      : 'Billed monthly. VAT included.';
    const prices = offer?.plans?.find((p) => p.id === id)?.prices;
    const line = promoLine(prices?.find((p) => p.interval === interval)?.promo, interval, PLANS[id][interval]);
    card.querySelector('.offer').textContent = line;
    card.querySelector('.offer').hidden = !line;
    const { text, does } = planButton(id, interval, { selling, signedIn, offer });
    const button = card.querySelector('.choose');
    button.textContent = text;
    button.dataset.does = does ?? '';
    button.disabled = busy || !does;
  }
  $('soon').hidden = selling || !!offer?.subscription || offer?.can === 'buy';
  $('sign-in-line').hidden = signedIn;
  $('yours').hidden = !signedIn;
  if (!signedIn) return;
  const mine = known
    ? yourPlan(offer, status)
    : { title: '…', text: busy ? 'Looking up your plan…' : 'Your plan couldn’t be read. Reload the page.', action: null };
  $('yours-plan').textContent = mine.title;
  $('yours-text').textContent = mine.text;
  $('yours-email').textContent = account.email ?? '';
  $('manage').hidden = mine.action !== 'manage' && mine.action !== 'fix';
  $('manage').textContent = mine.action === 'fix' ? 'Fix payment' : 'Manage plan';
  $('manage').disabled = busy;
  $('apple').hidden = mine.action !== 'apple';
}

async function refresh() {
  if (!account.session) {
    offer = status = null;
    known = false;
    return draw();
  }
  const [o, s] = await Promise.all([account.offer(), account.planStatus()]);
  offer = o;
  status = s;
  known = true;
  draw();
}

// One thing at a time: a second press while the server works does nothing.
async function work(text, what) {
  if (busy) return;
  busy = true;
  note(text);
  draw();
  try {
    await what();
  } catch (e) {
    if (!(e instanceof AccountError)) console.error(e);
    note(errorText(e), true);
    if (e?.code === 'sign_in') signIn(null);
  }
  busy = false;
  draw();
}

async function choose(plan) {
  if (!account.session) return signIn(plan);
  await work('Opening the payment…', async () => {
    await refresh();
    const { does } = planButton(plan, interval, { selling, signedIn: true, offer });
    if (does === 'change') {
      const told = await account.billing({ op: 'preview', plan, interval });
      note('');
      return askChange(plan, told);
    }
    if (does !== 'buy')
      return note(offer?.subscription ? 'You already have a plan. It is shown above.' : 'Plans aren’t on sale yet.');
    location.assign(payAddress(await account.checkout(plan, interval), local));
  });
}

// ------------------------------------------------------------------ changing the plan
let change = null;
function askChange(plan, told) {
  change = { plan, interval };
  $('change-title').textContent = `Switch to ${planName(plan)}?`;
  $('change-text').textContent = changeText(told, offer.subscription.plan, plan, interval);
  $('change-yes').textContent = `Switch to ${planName(plan)}`;
  $('change').showModal();
}
$('change-no').addEventListener('click', () => $('change').close());
$('change-yes').addEventListener('click', () => {
  $('change').close();
  const wanted = change;
  void work('Changing your plan…', async () => {
    const told = await account.billing({ op: 'change', ...wanted });
    await refresh();
    note(
      told.when === 'renewal'
        ? `Saved. ${planName(wanted.plan)} starts at your next renewal.`
        : `You have ${planName(wanted.plan)} now.`,
    );
  });
});

// ------------------------------------------------------------------ signing in
let chosen = null;
let address = '';
function signIn(plan) {
  chosen = plan;
  $('sign-title').textContent = plan ? `Sign in to get ${planName(plan)}` : 'Sign in to Terra Cloud';
  step('email');
  if (!$('sign').open) $('sign').showModal();
  $('email').focus();
}
function step(which) {
  $('email-form').hidden = which !== 'email';
  $('code-form').hidden = which !== 'code';
  $('sign-status').textContent = '';
}
async function inDialog(form, waiting, what) {
  const button = form.querySelector('[type=submit]');
  if (button.disabled) return;
  button.disabled = true;
  $('sign-status').textContent = waiting;
  try {
    await what();
  } catch (e) {
    $('sign-status').textContent = errorText(e);
  }
  button.disabled = false;
}
$('email-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void inDialog(e.target, 'Sending the code…', async () => {
    address = $('email').value.trim().toLowerCase();
    await account.sendCode(address);
    step('code');
    $('code-to').textContent = address;
    $('code').value = '';
    $('code').focus();
  });
});
$('code-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void inDialog(e.target, 'Signing in…', async () => {
    await account.enterCode(address, $('code').value.replace(/\s/g, ''));
    $('sign').close();
    void signedIn(chosen);
  });
});
$('other-address').addEventListener('click', () => {
  step('email');
  $('email').focus();
});
for (const b of document.querySelectorAll('[data-provider]'))
  b.addEventListener('click', async () => {
    $('sign-status').textContent = 'Opening the sign-in page…';
    sessionStorage.setItem('terra-period', interval);
    location.assign(await account.providerAddress(b.dataset.provider, location.origin + location.pathname, chosen));
  });
function signedIn(plan) {
  known = false;
  return plan ? choose(plan) : work('', refresh);
}
$('sign-close').addEventListener('click', () => $('sign').close());
for (const box of document.querySelectorAll('dialog'))
  box.addEventListener('click', (e) => e.target === box && box.close());

// ------------------------------------------------------------------ the page's own buttons
for (const b of document.querySelectorAll('[data-period]'))
  b.addEventListener('click', () => {
    if (interval === b.dataset.period) return;
    interval = b.dataset.period;
    draw();
    for (const price of document.querySelectorAll('.amt')) {
      price.classList.remove('go');
      void price.offsetWidth;
      price.classList.add('go');
    }
  });
for (const b of document.querySelectorAll('.choose'))
  b.addEventListener('click', () => {
    if (b.dataset.does === 'get') return location.assign('../#install');
    void choose(b.closest('[data-plan]').dataset.plan);
  });
$('sign-in').addEventListener('click', () => signIn(null));
$('sign-out').addEventListener('click', async () => {
  const left = account.signOut();
  note('');
  await refresh();
  await left;
});
$('manage').addEventListener('click', () =>
  work('Opening your plan…', async () => {
    location.assign(payAddress((await account.billing({ op: 'portal' })).url, local));
  }),
);
// Back from the payment or the customer page with the browser's Back button: read it all again.
addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  busy = false;
  void work('', refresh);
});

async function start() {
  draw();
  let back = false;
  let failed = '';
  try {
    back = await account.finishProvider(here.search);
  } catch (e) {
    failed = errorText(e);
  }
  if (here.search) history.replaceState(null, '', here.pathname + here.hash);
  if (back && sessionStorage.getItem('terra-period') === 'year') interval = 'year';
  selling = await account.selling().catch(() => false);
  draw();
  if (back) return signedIn(back.plan);
  if (account.session) await work('', refresh);
  // The computer apps' Manage plan opens #manage: straight to signing in.
  else if (here.hash === '#manage' && !failed) signIn(null);
  if (failed) note(failed, true);
}
void start();
