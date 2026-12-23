// The page Paddle's payment links open (supabase/functions/_shared/billing/env.ts). It shows what
// is bought and what Paddle doesn't say (14 days to change your mind), and opens Paddle's own form inside the
// page. On a wide screen everything is side by side; on a phone it is two steps (checkout.css).
// Production and sandbox are two pages, so a test payment can never run on the real one.
import { planMark } from '../plan-motion.js?v=1';
import { CLOUD, cloudFor } from '../account.js?v=2026-12-20c';
import { countries, needsPostcode, place } from './countries.js';
import { orderText, START_NOW } from './order-text.js?v=2026-12-21c';
import { PADDLE_TOKENS } from './tokens.js?v=2';

const $ = (id) => document.getElementById(id);
const shop = document.documentElement.dataset.shop;
const here = new URL(location.href);
const transaction = here.searchParams.get('_ptxn') || here.searchParams.get('txn') || '';
let cloud = CLOUD;
try {
  cloud = cloudFor(here, sessionStorage);
} catch {}

const mark = planMark();
let slow;
const stopOpening = () => {
  clearTimeout(slow);
  slow = undefined;
  mark.remove();
  $('say').classList.remove('opening');
};
const say = (head, body, { retry = false, opening = false } = {}) => {
  stopOpening();
  $('say').classList.toggle('recovery', !opening);
  document.body.classList.remove('ready');
  $('pay').inert = true;
  $('say').hidden = false;
  $('title').textContent = head;
  $('text').textContent = body;
  $('again').hidden = !retry;
};
$('again').addEventListener('click', () => location.reload());

// Our server, without a sign-in: the checkout's id says which one is meant.
async function ask(body) {
  const res = await fetch(`${cloud.url}/functions/v1/billing`, {
    method: 'POST',
    headers: { apikey: cloud.key, 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, transaction }),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

const load = () =>
  new Promise((done, failed) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
    script.onload = done;
    script.onerror = failed;
    document.head.append(script);
  });

// The steps on a phone: #payment is the second one, so the browser's Back goes to the first.
function step(move = false) {
  const second = location.hash === '#payment';
  document.body.dataset.step = second ? '2' : '1';
  $('stage-1').toggleAttribute('aria-current', !second);
  $('stage-2').toggleAttribute('aria-current', second);
  if (!move) return;
  scrollTo(0, 0);
  $('head').focus({ preventScroll: true });
}
addEventListener('hashchange', () => step(true));
$('go').addEventListener('click', () => {
  location.hash = 'payment';
});

// The buyer's country, in our own field: when Paddle knows it from the start, its form is one PayPal
// button and the card, without its Card and PayPal boxes. Without it Paddle asks by itself.
let told = '';
let waiting = 0;
const key = (p) => `${p.countryCode} ${p.postalCode ?? ''}`;
async function guess(price) {
  try {
    const { data } = await Promise.race([
      window.Paddle.PricePreview({ items: [{ priceId: price, quantity: 1 }] }),
      new Promise((_, no) => setTimeout(no, 4000)),
    ]);
    return place(data.address?.countryCode, data.address?.postalCode);
  } catch {
    return null;
  }
}
function fields() {
  const code = $('country').value;
  $('zip-box').hidden = !needsPostcode(code);
  $('zip-name').textContent = code === 'US' ? 'ZIP code' : 'Postcode';
}
function offer(at) {
  $('country').replaceChildren(...countries().map(([code, name]) => new Option(name, code)));
  $('country').value = at.countryCode;
  $('zip').value = at.postalCode ?? '';
  told = key(at);
  fields();
  $('place').hidden = false;
}
// Until Paddle has the new country, nothing can be paid with the old one's tax.
function settle(text = '') {
  clearTimeout(waiting);
  $('card').inert = text !== '';
  $('place-say').textContent = text;
}
function move(email) {
  const at = place($('country').value, $('zip').value);
  if (!at) return settle(`Enter your ${$('zip-name').textContent} to go on.`);
  if (key(at) === told) return settle();
  settle('Updating the price…');
  waiting = setTimeout(refused, 12_000);
  told = key(at);
  window.Paddle.Checkout.updateCheckout({ customer: { email, address: at } });
}
function refused() {
  told = '';
  settle(
    needsPostcode($('country').value)
      ? `Check your ${$('zip-name').textContent}, then try again.`
      : 'The country couldn’t be changed. Check your connection, then choose it again.',
  );
}

const gone = () =>
  say('This payment is closed', 'It was paid already, or you chose a plan again since. Open the plans to see what you have.');
const failed = () =>
  say(
    'The payment couldn’t be opened',
    'Check your connection, or turn off a blocker for this page. Nothing was charged.',
    { retry: true },
  );

function show(order, paid) {
  const text = orderText(order, paid);
  for (const spot of document.querySelectorAll('[data-k]')) spot.textContent = text[spot.dataset.k];
  $('who').hidden = !order.email;
  $('email').textContent = order.email ?? '';
}

async function start() {
  if (!/^txn_[a-z0-9]+$/.test(transaction))
    return say('Nothing to pay here', 'Choose a plan first. The payment then opens on this page.');
  const token = PADDLE_TOKENS[shop];
  if (!token) return say('Plans aren’t on sale yet', 'Nothing was charged.');
  // Paddle.js opens a pop-up by itself when it finds _ptxn: the form belongs in the page.
  here.searchParams.delete('_ptxn');
  here.searchParams.set('txn', transaction);
  history.replaceState(null, '', here);
  say('Loading checkout…', '', { opening: true });
  $('say').classList.add('opening');
  $('say').prepend(mark);
  // Include the initial order and script requests in the wait limit.
  slow = setTimeout(failed, 25_000);
  let order;
  try {
    [order] = await Promise.all([ask({ op: 'order' }), load()]);
  } catch {
    return failed();
  }
  if (slow === undefined) return;
  if (!order || order.environment !== shop) return gone();
  $('start').textContent = START_NOW;
  step();
  // Our server keeps that this line was shown, and the welcome email needs it. Without that, no form.
  try {
    if (!order.startNow && !(await ask({ op: 'start_now', on: true }))) return gone();
  } catch {
    return failed();
  }

  if (slow === undefined) return;
  let opened = false;
  try {
    if (shop === 'sandbox') window.Paddle.Environment.set('sandbox');
    window.Paddle.Initialize({
      token,
      eventCallback: ({ name, data }) => {
        if (!opened && slow === undefined) return;
        if (data?.totals && data.items?.length) show(order, data);
        if (opened && name === 'checkout.updated' && data?.customer?.address?.country_code === $('country').value) settle();
        if (opened && name === 'checkout.error' && $('card').inert) refused();
        if (name === 'checkout.loaded') {
          opened = true;
          stopOpening();
          $('say').hidden = true;
          $('pay').inert = false;
          document.body.classList.add('ready');
        }
        if (name === 'checkout.error' && !opened) {
          failed();
        }
      },
    });
    // The open form keeps its colours, unreadable on the page's new ones: it opens again.
    const dark = matchMedia('(prefers-color-scheme: dark)');
    dark.addEventListener('change', () => location.reload());
    const at = order.email && order.normal ? await guess(order.normal.price) : null;
    if (slow === undefined) return;
    if (at) {
      offer(at);
      $('country').addEventListener('change', () => {
        $('zip').value = '';
        fields();
        move(order.email);
        if (!$('zip-box').hidden) $('zip').focus();
      });
      $('zip').addEventListener('change', () => move(order.email));
    }
    window.Paddle.Checkout.open({
      transactionId: transaction,
      ...(order.email ? { customer: { email: order.email, ...(at ? { address: at } : {}) } } : {}),
      settings: {
        displayMode: 'inline',
        variant: 'one-page',
        locale: 'en',
        theme: dark.matches ? 'dark' : 'light',
        showAddDiscounts: false,
        // Not 'paddle-frame': Paddle.js removes elements with that name.
        frameTarget: 'pay-frame',
        frameInitialHeight: 680,
        frameStyle: 'width:100%;min-width:286px;min-height:640px;background:transparent;border:none',
        successUrl: new URL('/thanks/', location.origin).href,
      },
    });
  } catch {
    failed();
  }
}
void start();
