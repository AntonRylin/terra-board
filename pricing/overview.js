import { liveNotice, canUpgradeLive } from './live-usage.js?v=3';
import { keepText, planName, yourPlan } from '../plan-text.js?v=2026-12-26';

const $ = (id) => document.getElementById(id);
const bytes = (n) => {
  const scale = n >= 1024 ** 3 ? 3 : n >= 1024 ** 2 ? 2 : 1;
  const amount = new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(
    n / 1024 ** scale,
  );
  return (n && amount === '0' ? '<0.01' : amount) + ' ' + ['', 'KB', 'MB', 'GB'][scale];
};
const reset = (iso) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }) + ' UTC';

function showUsage(data, plan, offer) {
  const paid = plan === 'basic' || plan === 'pro';
  const allowance =
    'Your plan includes about ' +
    (plan === 'pro' ? 120 : 50) +
    ' board-hours a month. The daily limit is 10% of that allowance.';
  const ready = paid && Number.isFinite(data?.used) && data?.limit > 0;
  $('storage').hidden = !paid;
  $('amount').textContent = ready
    ? bytes(data.used) + ' of ' + bytes(data.limit) + ' used'
    : data === undefined
      ? 'Checking storage…'
      : 'Storage unavailable';
  $('storage-fill').parentElement.hidden = !ready;
  $('storage-fill').style.width = ready
    ? Math.min(100, (100 * data.used) / data.limit) + '%'
    : '0%';
  $('live').hidden = !paid;
  const live = data?.live;
  $('warning').hidden = true;
  $('limit-notice').hidden = true;
  const notice = liveNotice(live);
  $('live-offer').hidden = !paid || !canUpgradeLive(offer);
  $('live-offer').classList.toggle('at-risk', !!notice);
  $('pause-info').hidden = false;
  $('readings').hidden = !live;
  if (!live) {
    $('live-info').textContent =
      data === undefined ? 'Checking usage…' : allowance + ' Usage figures aren’t available yet.';
    return;
  }
  for (const period of ['day', 'month']) {
    const value = live[period] + '%';
    $(period + '-amount').textContent = value + ' used';
    $(period + '-fill').style.width = value;
    $(period + '-fill').classList.toggle('full', live[period] >= 100);
    $(period + '-reset').textContent = 'Resets ' + reset(live[period + 'Reset']);
  }
  if (notice?.reset) {
    $('limit-notice').hidden = false;
    $('limit-title').textContent = notice.title;
    $('limit-reset').textContent =
      'Resets on ' + reset(notice.reset) + '. Live updates are paused. Your edits still sync.';
    $('pause-info').hidden = true;
  } else if (notice?.warning) {
    $('warning').hidden = false;
    $('warning').textContent = notice.warning;
  }
  $('live-info').textContent = allowance + ' Recent activity may take a few minutes to appear.';
}

export function renderOverview({ signedIn, email, offer, status, known, overview, busy }) {
  const personal = signedIn && location.hash === '#manage';
  // Each is in the menu twice: for a wide window and for a phone.
  for (const node of document.querySelectorAll('[data-login]')) node.hidden = signedIn;
  for (const node of document.querySelectorAll('[data-person]')) node.hidden = !signedIn;
  if (!signedIn) $('person').open = false;
  $('comparison').hidden = personal;
  $('plan-link').hidden = !signedIn;
  $('yours').hidden = !personal;
  if (!personal) hideHelp();
  if (!signedIn) {
    $('live-button').setAttribute('aria-expanded', 'false');
    $('meters').hidden = true;
  }
  const name = overview?.name?.trim().split(/\s+/)[0];
  for (const node of document.querySelectorAll('[data-name]')) node.textContent = name || 'Account';
  for (const node of document.querySelectorAll('[data-initial]'))
    node.textContent = Array.from(name || email || 'T')[0].toLocaleUpperCase();
  $('greeting').textContent = name ? 'Hi, ' + name : 'My account';
  for (const node of document.querySelectorAll('[data-email]')) node.textContent = email || '';
  $('yours-email').textContent = email || '';
  const mine = known
    ? yourPlan(offer, status)
    : {
        title: 'Terra Cloud',
        text: busy ? 'Looking up your plan…' : 'Your plan couldn’t be read. Reload the page.',
      };
  const sub = offer?.subscription;
  // The catalog amount is in EUR. Only the billing provider knows this customer's actual rate.
  const rate = sub ? (sub.interval === 'year' ? 'Yearly' : 'Monthly') : '';
  $('yours-plan').textContent = sub ? 'Terra Cloud ' + planName(sub.plan) : mine.title;
  $('yours-text').textContent = [rate, mine.text].filter(Boolean).join(' · ');
  $('plan-summary').textContent = [mine.title, mine.text].filter(Boolean).join(' · ');
  $('keep').textContent = keepText(offer);
  $('keep').hidden = !$('keep').textContent;
  $('keep').disabled = busy;
  $('manage').hidden = !['manage', 'fix'].includes(mine.action);
  $('manage-label').textContent = mine.action === 'fix' ? 'Fix payment' : 'Billing and invoices';
  $('manage-detail').textContent =
    sub?.provider === 'paddle'
      ? 'Check your price, view invoices, update your card or cancel your subscription with Paddle'
      : 'Manage your subscription and payment method';
  $('manage').disabled = busy;
  for (const node of document.querySelectorAll('[data-sign-out]')) node.disabled = busy;
  $('apple').hidden = mine.action !== 'apple';
  const plan = offer?.plan ?? sub?.plan ?? status?.grant?.plan;
  showUsage(overview && overview.plan !== plan ? null : overview, known ? plan : null, offer);
}

$('live-button').addEventListener('click', (e) => {
  $('meters').hidden = !$('meters').hidden;
  e.currentTarget.setAttribute('aria-expanded', String(!$('meters').hidden));
});

const host = document.querySelector('.explain'),
  btn = host.querySelector('button'),
  tip = $('hint');
let pinned = false,
  timer;
function showHelp() {
  clearTimeout(timer);
  tip.hidden = false;
}
function hideHelp() {
  pinned = false;
  clearTimeout(timer);
  tip.hidden = true;
}
host.onpointerenter = (e) => {
  if (e.pointerType === 'mouse') showHelp();
};
host.onpointerleave = () => {
  if (!pinned && !btn.matches(':focus-visible')) timer = setTimeout(hideHelp, 160);
};
btn.onfocus = () => {
  if (btn.matches(':focus-visible')) showHelp();
};
btn.onblur = hideHelp;
btn.onclick = () => {
  if (pinned) hideHelp();
  else {
    pinned = true;
    showHelp();
  }
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') hideHelp();
});
document.addEventListener('pointerdown', (e) => {
  if (!host.contains(e.target)) hideHelp();
});
