// The page itself: which account, then back to the AI app. See connect.js.
import { Account, cloudFor, errorText } from '../../account.js';
import { approve, connectText, enterPassword, hasPassword, isOver, requestId, sendCode } from './connect.js?v=2';

// The one app that may be let in here: the id Terra Cloud knows the connector by, not a secret
// (cloud/connector/README.md).
let CONNECTOR = { client: '75a451c4-1974-4edb-abcb-145457184e0b', callback: 'https://mcp.terraboard.app/callback' };

const $ = (id) => document.getElementById(id);
const here = new URL(location.href);
const cloud = cloudFor(here, sessionStorage);
// A try on this computer only: the stand-in for Terra Cloud says who the connector is.
if (['localhost', '127.0.0.1'].includes(here.hostname)) {
  if (here.searchParams.get('client'))
    sessionStorage.setItem('terra-connector', JSON.stringify({ client: here.searchParams.get('client'), callback: here.searchParams.get('callback') }));
  CONNECTOR = JSON.parse(sessionStorage.getItem('terra-connector') || 'null') ?? CONNECTOR;
}
const account = new Account({ cloud, store: localStorage, flow: sessionStorage });
let id = requestId(here.search);
let address = '';

function show(which) {
  for (const part of document.querySelectorAll('[data-step]')) part.hidden = part.dataset.step !== which;
  say('');
  if (which === 'account') {
    $('who').textContent = account.email || 'Your Terra Board account';
    $('initial').textContent = (account.email || 'T')[0].toUpperCase();
  }
  const first = document.querySelector(`[data-step="${which}"] :is(input, h1[tabindex])`);
  first?.focus({ preventScroll: true });
}
const say = (text) => ($('status').textContent = text);
function over(text) {
  show('over');
  $('over-text').textContent = text;
}
function failed(error) {
  const text = connectText(error) ?? errorText(error);
  if (isOver(error)) return over(text);
  if (error?.code === 'sign_in') show('email');
  say(text);
}
// One thing at a time; every button waits meanwhile.
async function work(waiting, what) {
  const buttons = [...document.querySelectorAll('button')];
  if (buttons.some((b) => b.disabled)) return;
  for (const b of buttons) b.disabled = true;
  say(waiting);
  let leaving = false;
  try {
    leaving = (await what()) === 'leaving';
  } catch (error) {
    failed(error);
  }
  if (!leaving) for (const b of buttons) b.disabled = false;
}
const connect = async () => {
  say('Connecting…');
  location.replace(await approve({ account, id, ...CONNECTOR }));
  return 'leaving';
};

$('email-form').addEventListener('submit', (e) => {
  e.preventDefault();
  address = $('email').value.trim().toLowerCase();
  void work('One moment…', async () => {
    if (await hasPassword(address)) {
      $('password-for').textContent = address;
      $('password').value = '';
      return show('password');
    }
    say('Sending the code…');
    await sendCode(account, address);
    $('code-to').textContent = address;
    $('code').value = '';
    show('code');
  });
});
$('code-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void work('Signing in…', async () => {
    await account.enterCode(address, $('code').value.replace(/\s/g, ''));
    show('account');
    return connect();
  });
});
$('password-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void work('Signing in…', async () => {
    await enterPassword(account, address, $('password').value);
    $('password').value = '';
    show('account');
    return connect();
  });
});
$('password-other').addEventListener('click', () => show('email'));
$('other-address').addEventListener('click', () => show('email'));
for (const b of document.querySelectorAll('[data-provider]'))
  b.addEventListener('click', () =>
    work('Opening the sign-in page…', async () => {
      // The request waits in this tab while Google or Apple asks.
      location.assign(await account.providerAddress(b.dataset.provider, here.origin + here.pathname, id));
      return 'leaving';
    }),
  );
$('continue').addEventListener('click', () => work('Connecting…', connect));
$('other-account').addEventListener('click', () => {
  void account.signOut();
  show('email');
});
// Safari shows a button pressed only on a page that listens for touches.
addEventListener('touchstart', () => {}, { passive: true });
// Back from Google's page with the browser's Back button: the buttons work again.
addEventListener('pageshow', (e) => e.persisted && location.reload());

async function start() {
  // Never inside another page, where a press could be tricked out of someone.
  if (window.top !== window.self) return over(connectText({ code: 'refused' }));
  // Back from Google or Apple, also after Cancel there: the request waited in this tab.
  const returned = here.searchParams.has('code') || here.searchParams.has('error');
  if (returned)
    try {
      id = requestId(new URLSearchParams({ authorization_id: JSON.parse(sessionStorage.getItem('terra-sign-in')).plan }));
    } catch {}
  let back = false;
  let wrong = '';
  try {
    back = await account.finishProvider(here.search);
  } catch (error) {
    wrong = errorText(error);
  }
  if (!id) return over(connectText({ code: 'old' }));
  // Reloading must not hand in Google's one-time answer again.
  if (returned) history.replaceState(null, '', here.pathname + '?authorization_id=' + encodeURIComponent(id));
  show(account.session ? 'account' : 'email');
  say(wrong);
  if (back) void work('Connecting…', connect);
}
void start();
