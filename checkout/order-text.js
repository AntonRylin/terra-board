// The sentences and amounts of the checkout page. order: what our server says about this checkout
// (billing_order); paid: what Paddle's form reports (its totals, in whole currency units). Nothing
// of the page here, so tests/checkout-page.test.mjs reads them.
import { day, launchCreditLine, planName, PLANS } from '../plan-text.js?v=2026-12-21c';

// The line under the price. The server keeps the same one with the checkout (functions/billing/order.ts).
export const START_NOW = '14 days to change your mind, full money back.';

const amount = (value, currency, exact = false) =>
  new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'en-IE', {
    style: 'currency',
    currency,
    ...(!exact && Number.isInteger(value) ? { minimumFractionDigits: 0 } : {}),
  }).format(value);

// The same day of the month later, or that month's last one.
export function later(from, interval, count) {
  const to = new Date(from);
  if (interval === 'day' || interval === 'week') to.setDate(to.getDate() + count * (interval === 'week' ? 7 : 1));
  else {
    const months = interval === 'year' ? 12 * count : count;
    to.setMonth(to.getMonth() + months);
    if (to.getDate() !== from.getDate()) to.setDate(0);
  }
  return to;
}

const NO_VAT = new Set(['US', 'CA', 'AU', 'NZ', 'IN', 'SG', 'JP', 'MY', 'HK', 'BR']);
export function taxName(country, currency) {
  return (country ? NO_VAT.has(country) : currency === 'USD') ? 'tax' : 'VAT';
}

export function orderText(order, paid, now = new Date()) {
  const { currency_code: currency, totals, recurring_totals: next, items } = paid;
  const item = items[0];
  const per = order.interval === 'year' ? 'year' : 'month';
  const tax = taxName(paid.customer?.address?.country_code, currency);
  const name = order.planName || planName(order.plan);
  const uploads = PLANS[order.plan]?.uploads;
  const limit = uploads ? ' Up to ' + uploads.toLocaleString('en-US') + ' new uploads per UTC day across your boards, including files others add.' : '';
  const trial = item.trial_period;
  const promo = order.promotion;
  const credit = launchCreditLine(order.plan, order.interval, order.launchCreditUntil, now);
  const normal =
    order.normal?.amount != null && order.normal.currency === currency
      ? `${amount(order.normal.amount / 100, currency)} a ${per}`
      : 'the normal price';
  const cancel = `${per === 'year' ? 'We remind you by email at least 30 days before each renewal. ' : ''}Cancel any time in Terra Board. After the 14 days, unused time isn’t refunded, except in the cases in our refund policy.`;

  let small = `a ${per}`;
  let renew = `Renews at ${amount(next.total, currency)} on ${day(later(now, per, 1))}, then every ${per}.`;
  if (trial) {
    const length = `${trial.frequency} ${trial.interval}${trial.frequency === 1 ? '' : 's'}`;
    small = `for your first ${length}`;
    renew = `From ${day(later(now, trial.interval, trial.frequency))} it costs ${amount(next.total, currency)} a ${per}.`;
  } else if (!promo && credit) {
    // The payment time determines the exact credit. Don't show an unextended date.
    renew = credit + ' After that, your plan renews at ' + amount(next.total, currency) + ' a ' + per + '.';
  } else if (promo?.kind === 'reduced') {
    // No date: a launch purchase gets its free days added to the first period.
    renew =
      per === 'year'
        ? `Your first year is ${promo.percent}% off. After that it renews at ${normal}.`
        : `Your first ${Math.min(promo.months, 6)} payments are ${promo.percent}% off. After that it costs ${normal}.`;
  }
  return {
    name,
    both: `${name}, ${per === 'year' ? 'yearly' : 'monthly'}`,
    what: `Terra Cloud for your boards. Billed ${per === 'year' ? 'yearly' : 'monthly'}.${limit}`,
    price: amount(totals.total, currency),
    small,
    subName: `Price without ${tax}`,
    sub: amount(totals.total - totals.tax, currency, true),
    taxName: tax === 'VAT' ? 'VAT' : 'Tax',
    tax: amount(totals.tax, currency, true),
    total: amount(totals.total, currency, true),
    included: `${amount(totals.tax, currency, true)} ${tax} included`,
    renew: `${renew} ${cancel}`,
  };
}
