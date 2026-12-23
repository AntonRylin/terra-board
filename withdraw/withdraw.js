// The withdrawal page: write, check, confirm. It works without an account; somebody who is signed in here
// sends their sign-in along, so their own purchase can be given back without anybody looking at it
// (supabase/functions/billing/withdraw.ts).
import { Account, cloudFor } from '../account.js';

const $ = (id) => document.getElementById(id);
const account = new Account({ cloud: cloudFor(new URL(location.href), sessionStorage), store: localStorage, flow: sessionStorage });
const form = $('form');
let said = null;

const show = (id) => {
  for (const s of document.querySelectorAll('main section')) s.hidden = s.id !== id;
  scrollTo(0, 0);
  document.querySelector(`#${id} h1[tabindex]`)?.focus();
};
if (account.email) form.elements.email.value = account.email;

form.addEventListener('submit', (e) => {
  e.preventDefault();
  said = Object.fromEntries([...new FormData(form)].map(([k, x]) => [k, String(x).trim()]));
  const rows = [['Plan', `Terra Board ${form.elements.plan.selectedOptions[0].text}`], ['Name', said.name],
    ['Account', said.email]];
  if (said.order) rows.push(['Order number', said.order]);
  $('said').replaceChildren(...rows.map(([name, text]) => {
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = name;
    dd.textContent = text;
    row.append(dt, dd);
    return row;
  }));
  $('wrong').hidden = true;
  show('check');
});
$('back').addEventListener('click', () => show('write'));

$('confirm').addEventListener('click', async () => {
  $('confirm').disabled = $('back').disabled = true;
  $('wrong').hidden = true;
  try {
    // A sign-in that can't be renewed must not stop a withdrawal.
    const token = account.session ? await account.token().catch(() => undefined) : undefined;
    const told = await account.post('/functions/v1/billing', { op: 'withdraw', ...said }, token);
    if (!told.ok || !told.data?.at) throw Error(String(told.status));
    $('at').textContent = new Date(told.data.at).toLocaleString('en-GB',
      { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    if (!told.data.mailed) $('mailed').textContent = 'If we know this address from an account or a purchase, a confirmation comes by email. Keep a picture of this page too.';
    show('done');
  } catch {
    $('wrong').textContent = 'That didn’t work, so we haven’t got your withdrawal yet. Try again in a moment, or write to support@terraboard.app: an email counts just the same.';
    $('wrong').hidden = false;
  } finally {
    $('confirm').disabled = $('back').disabled = false;
  }
});
