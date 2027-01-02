// The plans page: monthly or yearly, signing in, choosing, changing and managing a plan. Prices
// stand in the page itself; without this script (or before selling starts) it is a plain price list.
import { renderOverview } from './overview.js?v=6';
import { changeResult } from './change-result.js?v=2';
import { planMark } from '../plan-motion.js?v=1';
import { Account, AccountError, cloudFor, errorText, payAddress } from '../account.js?v=2026-12-21a';
import { money, aMonth, changeText, keepText, launchCreditLine, planButton, planName, PLANS, promoLine } from '../plan-text.js?v=2026-12-26';

const $ = (id) => document.getElementById(id);
const here = new URL(location.href);
const local = /^(localhost|127\.0\.0\.1)$/.test(here.hostname);
const account = new Account({ cloud: cloudFor(here, sessionStorage), store: localStorage, flow: sessionStorage,
  fetch: (url, init) => fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(15000) }),
});
let interval = 'month';
// Until a period is picked here, the page shows the one the person pays for.
let picked = false;
let selling = false;
// The server said whether plans are on sale. Until then the page says nothing about it.
let answered = false;
let offer = null;
let status = null;
let overview;
let generation = 0;
let resetTimer;
// Signed in, but the plan couldn't be read: say so instead of showing "Free".
let known = false;
let busy = false;

const note = (text, bad = false) => {
  $('note').textContent = text;
  $('note').classList.toggle('bad', bad);
  $('note').hidden = !text;
};

function draw() {
  for (const b of document.querySelectorAll('[data-period]')) {
    b.setAttribute('aria-pressed', String(b.dataset.period === interval));
    b.disabled = busy;
  }
  const signedIn = !!account.session;
  for (const card of document.querySelectorAll('[data-plan]')) {
    const id = card.dataset.plan;
    const yearly = interval === 'year';
    card.querySelector('.amt').textContent = aMonth(PLANS[id][interval], interval);
    const dollars = money(PLANS[id].us[interval], 'USD').replace(/^US/, '');
    card.querySelector('.per').replaceChildren(
      yearly ? 'Billed yearly. EU VAT included.' : 'Billed monthly. EU VAT included.',
      document.createElement('br'),
      'US ' + dollars + (yearly ? ' a year' : ' a month') + ' plus tax',
    );
    const price = offer?.plans?.find((p) => p.id === id)?.prices?.find((p) => p.interval === interval);
    const line = price && !price.promo && offer.can === 'buy'
      ? launchCreditLine(id, interval, offer.launchCreditUntil)
      : promoLine(price?.promo, interval, PLANS[id][interval]);
    card.querySelector('.offer').textContent = line;
    card.querySelector('.offer').hidden = !line;
    const { text, does } = planButton(id, interval, { selling, signedIn, offer });
    const button = card.querySelector('.choose');
    if (button.hasAttribute('aria-busy')) continue;
    button.textContent = text;
    button.dataset.does = does ?? '';
    button.disabled = busy || !does;
  }
  // Only here, not in the page: search engines and AI read the page without this script.
  $('soon').textContent = 'Plans aren’t on sale right now.';
  $('soon').hidden = !answered || selling || !!offer?.subscription || offer?.can === 'buy';
  $('sign-in-line').hidden = signedIn;
  renderOverview({signedIn,email:account.email,offer,status,known,overview,busy});
}

async function refresh() {
  clearTimeout(resetTimer);
  const request = ++generation;
  if (!account.session) {
    offer = status = null;
    overview = undefined;
    known = false;
    picked = false;
    return draw();
  }
  const [o, s] = await Promise.all([account.offer(), account.planStatus()]);
  if(request !== generation || !account.current()) return;
  offer = o;
  status = s;
  known = true;
  if (!picked && offer?.subscription) interval = offer.subscription.interval;
  draw();
  // Storage is independent of payment. Never delay checkout for this lookup.
  const session = account.session;
  void account.signedIn('/rest/v1/rpc/account_overview', {}).catch(()=>null).then(result=>{
    if (request !== generation) return;
    if (!account.session) return refresh();
    if (!account.current(session)) return;
    overview = result?.ok ? result.data : null;
    // A tab left open overnight must not keep yesterday's pause.
    const delay = Date.parse(overview?.live?.dayReset) - Date.now();
    if (delay > 0 && delay < 2 ** 31 - 2000) {
      resetTimer = setTimeout(() => {
        if (!busy && !document.querySelector('dialog[open]') && account.current(session)) void work('', refresh);
      }, delay + 1000);
    }
    draw();
  });
}

// One thing at a time: a second press while the server works does nothing.
async function work(text, what) {
  if (busy) return;
  busy = true;
  note(text);
  if (text) $('note').prepend(planMark());
  draw();
  try {
    await what();
  } catch (e) {
    if (!(e instanceof AccountError)) console.error(e);
    note(errorText(e), true);
    if (e?.code === 'sign_in') signIn(null);
  }
  $('note').querySelector('.plan-motion')?.remove();
  busy = false;
  draw();
}

// Keep the button's dimensions and accessible label while the logo draws.
// A refresh may redraw the cards several times before the shop answers.
function loading(button, message) {
  const label = document.createElement('span');
  label.textContent = button.textContent;
  button.replaceChildren(label, planMark());
  button.setAttribute('aria-busy', 'true');
  button.setAttribute('aria-label', message);
  button.disabled = true;
  return () => {
    button.replaceChildren(label.textContent);
    button.removeAttribute('aria-busy');
    button.removeAttribute('aria-label');
    button.disabled = false;
  };
}

async function choose(plan) {
  if (!account.session) return signIn(plan);
  if (busy) return;
  const button = document.querySelector(`[data-plan="${plan}"] .choose`);
  const stop = loading(button, offer?.subscription ? 'Checking your plan…' : 'Opening checkout…');
  let leaving = false;
  try {
    await work('', async () => {
      await refresh();
      const { does } = planButton(plan, interval, { selling, signedIn: true, offer });
      if (does === 'change') {
        const told = await account.billing({ op: 'preview', plan, interval });
        return askChange(plan, told);
      }
      if (does !== 'buy')
        return note(offer?.subscription ? 'You already have a plan. It is shown above.' : 'Plans aren’t on sale yet.');
      location.assign(payAddress(await account.checkout(plan, interval), local));
      leaving = true;
    });
  } finally {
    const restore = () => { stop(); draw(); };
    if (leaving) {
      // Keep the mark in place until the next document paints. Restore on browser Back.
      window.addEventListener('pageshow', restore, {once:true});
    } else restore();
  }
}

// Takes back a cancellation or a booked change, after the same question as any change.
function keep() {
  return work('Checking your plan…', async () => {
    await refresh();
    if (!keepText(offer)) return note('');
    const { plan } = offer.subscription;
    interval = offer.subscription.interval;
    const told = await account.billing({ op: 'preview', plan, interval });
    note('');
    askChange(plan, told);
  });
}

// Keep the confirmation in view until the server confirms the requested outcome.
let change = null;
const dialog = $('change');
const yes = $('change-yes');
const no = $('change-no');
function askChange(plan, told) {
  change = { plan, interval };
  dialog.classList.remove('confirmed', 'result');
  dialog.querySelector('.plan-motion')?.remove();
  yes.hidden = false;
  no.textContent = 'Cancel';
  no.classList.add('secondary');
  const same = told.when === 'same';
  $('change-title').textContent = `${same ? 'Keep' : 'Switch to'} ${planName(plan)}?`;
  $('change-text').textContent = changeText(told, offer.subscription, plan, interval);
  yes.textContent = told.when === 'now' && told.due?.amount > 0
    ? `Pay ${money(told.due.amount, told.due.currency)} and switch`
    : `${same ? 'Keep' : 'Switch to'} ${planName(plan)}`;
  dialog.showModal();
}
function finishChange(title, text, confirmed = false) {
  dialog.classList.add('result');
  if (confirmed) {
    dialog.prepend(planMark());
    dialog.classList.add('confirmed');
  }
  $('change-title').textContent = title;
  $('change-text').textContent = text;
  yes.hidden = true;
  no.textContent = confirmed ? 'Done' : 'Close';
  no.classList.remove('secondary');
  no.focus();
}
no.addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', (event) => {
  if (yes.disabled) event.preventDefault();
});
yes.addEventListener('click', () => {
  if (busy || !change) return;
  const wanted = change;
  change = null;
  const stop = loading(yes, 'Changing your plan…');
  no.disabled = true;
  const slow = setTimeout(() => {
    $('change-text').textContent = 'Still confirming your plan. You don’t need to pay again.';
  }, 6000);
  void work('', async () => {
    let result;
    let failure;
    try {
      const told = await account.billing({ op: 'change', ...wanted });
      const until = Date.now() + 30000;
      do {
        try {
          await refresh();
          result = changeResult(offer, wanted, told.when);
        } catch (e) {
          if (e?.code === 'sign_in') throw e;
          // A missed read after submission is not grounds to submit another payment.
        }
        if (result || Date.now() >= until || !account.session || !account.current()) break;
        await new Promise(resolve => setTimeout(resolve, 2000));
      } while (Date.now() < until);
    } catch (e) {
      failure = e;
    } finally {
      clearTimeout(slow);
      stop();
      no.disabled = false;
    }
    if (!account.session || !account.current() || failure?.code === 'sign_in') {
      dialog.close();
      throw new AccountError('sign_in');
    }
    if (result) return finishChange(result.title, result.text, true);
    if (failure instanceof AccountError && !['offline', 'provider'].includes(failure.code))
      return finishChange('Check your plan', errorText(failure));
    finishChange('Still waiting for confirmation', 'Check My account in a minute before trying again.');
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
  if (!plan) history.replaceState(null, '', location.pathname + '#manage');
  overview = undefined;
  offer = status = null;
  window.scrollTo(0,0);
  known = false;
  return plan ? choose(plan) : work('', refresh);
}
$('sign-close').addEventListener('click', () => $('sign').close());
for (const box of document.querySelectorAll('dialog'))
  box.addEventListener('click', (e) => e.target === box && !yes.disabled && box.close());

// ------------------------------------------------------------------ the page's own buttons
for (const b of document.querySelectorAll('[data-period]'))
  b.addEventListener('click', () => {
    if (interval === b.dataset.period) return;
    interval = b.dataset.period;
    picked = true;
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
    picked = true;
    void choose(b.closest('[data-plan]').dataset.plan);
  });
$('keep').addEventListener('click', () => void keep());
for (const b of document.querySelectorAll('[data-login]')) b.addEventListener('click', () => signIn(null));
$('sign-in').addEventListener('click', () => signIn(null));
for (const b of document.querySelectorAll('[data-sign-out]'))
  b.addEventListener('click', async () => {
    history.replaceState(null, '', location.pathname);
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
// Coming back from checkout, another tab or the app: re-read the server's answer.
// Reopen the page for a different account so no old confirmation dialog survives.
function accountChanged() {
  if (account.current()) return false;
  location.reload();
  return true;
}
addEventListener('storage', accountChanged);
addEventListener('pageshow', (e) => {
  if (!e.persisted || accountChanged()) return;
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
  if (back?.plan) picked = true;
  selling = await account.selling().then((on) => ((answered = true), on), () => false);
  draw();
  if (back) return signedIn(back.plan);
  if (account.session) await work('', refresh);
  if (failed) return note(failed, true);
  asked();
}
// The apps' Upgrade and Renew buttons open #basic or #pro: that plan is marked and one press from
// buying; somebody who has a plan is asked about the change at once.
function asked() {
  draw();
  document.querySelector('.plan.asked')?.classList.remove('asked');
  if (location.hash === '#manage') {
    if (!account.session) signIn(null);
    else window.scrollTo(0,0);
    return;
  }
  if (location.hash === '#plans') window.scrollTo(0,0);
  const plan = /^#(basic|pro)$/.exec(location.hash)?.[1];
  if (!plan) return;
  const card = document.querySelector(`[data-plan="${plan}"]`);
  card.classList.add('asked');
  card.scrollIntoView({ block: 'center' });
  card.querySelector('.choose').focus({ preventScroll: true });
  if (!offer?.subscription) return;
  interval = offer.subscription.interval;
  draw();
  if (offer.subscription.plan === plan && keepText(offer)) void keep();
  else if (planButton(plan, interval, { selling, signedIn: true, offer }).does === 'change') void choose(plan);
}
// A second app link can reuse the same browser tab without reloading the pricing page.
void start().then(() => {
  const working = () => busy || document.querySelector('dialog[open]');
  const back = () => {
    if (accountChanged() || !account.session || working()) return;
    void work('', refresh);
  };
  addEventListener('focus', back);
  addEventListener('online', back);
  addEventListener('hashchange', () => {
    if (!working()) asked();
    else draw();
  });
});
