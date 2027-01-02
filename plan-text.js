// The sentences about prices and a person's plan on the pricing and thanks pages. Nothing of the
// page here, so tests/site-plans.test.mjs reads them.
export const PLANS = {
  basic: { name: 'Basic', month: 750, year: 7200, us: { month: 900, year: 8640 }, uploads: 2000 },
  pro: { name: 'Pro', month: 1500, year: 14400, us: { month: 1800, year: 17280 }, uploads: 2000 },
};
export const planName = (id) => PLANS[id]?.name ?? (id ? id[0].toUpperCase() + id.slice(1) : 'Free');

export function money(amount, currency = 'EUR') {
  const format = new Intl.NumberFormat('en-IE', { style: 'currency', currency });
  const digits = format.resolvedOptions().maximumFractionDigits;
  return format.format(amount / 10 ** digits).replace(/\.0+$/, '');
}
export const day = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
// Yearly is shown as a price for a month; the whole amount comes at the checkout (owner, 17 Dec).
export const aMonth = (cents, interval) => money(interval === 'year' ? cents / 12 : cents);
const often = (interval) => (interval === 'year' ? 'yearly' : 'monthly');

// The promotion line under a price (billing_offer's promo, the server's pick for this person):
// the reduced price and always what follows it. Empty without one: the line stays hidden.
export function promoLine(promo, interval, full) {
  if (!promo) return '';
  const then = `then ${aMonth(full, interval)} a month`;
  if (promo.kind === 'intro' && promo.intro) {
    const { days, months, cents } = promo.intro;
    const first = days === 7 ? 'week' : days ? `${days} days` : months === 1 ? 'month' : `${months} months`;
    return `${money(cents)} for your first ${first}, ${then}`;
  }
  if (promo.kind === 'free' && promo.months)
    return `${promo.months === 1 ? 'First month' : `First ${promo.months} months`} free, ${then}`;
  if (promo.kind === 'reduced' && promo.amount) {
    const price = `${aMonth(promo.amount, interval)} a month`;
    if (interval === 'year') return `${promo.percent}% off the first year: ${price}, ${then}`;
    // 7 and 8 months are Stripe's coupons, which also cover the free days added: 6 payments each
    // (docs/billing-plans.md, "The launch offer").
    return `${promo.percent}% off your first ${Math.min(promo.months, 6)} payments: ${price}, ${then}`;
  }
  return '';
}

// Only the server can tell whether a first purchase still qualifies. A grant
// alone is not enough, as it may already have been credited to a purchase.
export function launchCreditLine(plan, interval, until, now = Date.now()) {
  if (!['month', 'year'].includes(interval) || !(Date.parse(until) > now)) return '';
  if (plan !== 'basic' && plan !== 'pro') return '';
  const days = Math.ceil((Date.parse(until) - now) / 86400000);
  return `Pay today. We add ${days} free ${days === 1 ? 'day' : 'days'} to your first ${interval} of ${planName(plan)}.`;
}

// Another plan or period is booked for the next renewal.
const waiting = (sub) =>
  !!sub?.renews && !!sub.nextPlan && (sub.nextPlan !== sub.plan || sub.nextInterval !== sub.interval);

// The way back after cancelling or booking a change: what its button says, or '' when there is nothing to undo.
export function keepText(offer) {
  const sub = offer?.subscription;
  if (!sub || offer.can !== 'change' || (sub.renews && !waiting(sub))) return '';
  return waiting(sub) && sub.nextPlan === sub.plan ? `Stay on ${often(sub.interval)}` : `Keep ${planName(sub.plan)}`;
}

// "Your plan": { title, text, action: 'manage' | 'fix' | 'apple' | null }.
export function yourPlan(offer, status) {
  const sub = offer?.subscription;
  const grant = status?.grant;
  const end = status?.end;
  if (sub) {
    const title = `${planName(sub.plan)}, ${often(sub.interval)}`;
    const apple = sub.provider === 'apple';
    if (sub.late)
      return {
        title,
        text: 'Your last payment didn’t go through. Fix it to keep your plan.',
        action: apple ? 'apple' : 'fix',
      };
    const at = sub.periodEnd && day(sub.periodEnd);
    const next = sub.nextPlan === sub.plan ? often(sub.nextInterval) : `${planName(sub.nextPlan)}, ${often(sub.nextInterval)},`;
    const text = !at ? '' : !sub.renews ? `Cancelled. It runs until ${at}.` : waiting(sub) ? `Changes to ${next} on ${at}.` : `Renews on ${at}.`;
    return apple
      ? { title, text: `${text} Bought in the iPhone or iPad app.`.trim(), action: 'apple' }
      : { title, text, action: 'manage' };
  }
  if (grant) return { title: planName(grant.plan), text: `Free for you until ${day(grant.until)}.`, action: null };
  if (offer?.given) return { title: offer.planName, text: 'This plan was given to your account.', action: null };
  if (end)
    return {
      title: 'Free',
      text: end.removedAt
        ? `Your ${planName(end.plan)} plan ended on ${day(end.endedAt)}. The cloud copies have been removed.`
        : `Your ${planName(end.plan)} plan ended on ${day(end.endedAt)}. Your cloud boards are read-only and stay until ${day(end.keepUntil)}.`,
      action: null,
    };
  return { title: 'Free', text: '', action: null };
}

// What a plan's button says and does: 'buy', 'change', 'get' (the app's download) or null (nothing).
export function planButton(id, interval, { selling, signedIn, offer }) {
  const name = planName(id);
  const get = { text: 'Get Terra Board', does: 'get' };
  if (!signedIn) return selling ? { text: `Choose ${name}`, does: 'buy' } : get;
  const sub = offer?.subscription;
  // Taking back a cancellation or a booked change is keepText's button, above the plans.
  if (sub && sub.plan === id && sub.interval === interval) return { text: 'Current plan', does: null };
  if (waiting(sub) && sub.nextPlan === id && sub.nextInterval === interval)
    return { text: sub.periodEnd ? `Starts on ${day(sub.periodEnd)}` : 'Starts at your next renewal', does: null };
  const sold = offer?.plans?.find((p) => p.id === id)?.prices?.some((p) => p.interval === interval);
  if (sold && offer.can === 'buy') return { text: `Choose ${name}`, does: 'buy' };
  if (sold && offer.can === 'change')
    return { text: sub?.plan === id ? `Switch to ${often(interval)}` : `Switch to ${name}`, does: 'change' };
  if (offer?.given && offer.plan === id) return { text: 'Current plan', does: null };
  return sub || offer?.given ? { text: name, does: null } : get;
}

// What a change does, said before it is made (the billing function's preview). sub: what they have.
export function changeText(told, sub, to, interval) {
  const per = interval === 'year' ? 'a year' : 'a month';
  // Older servers only returned catalog prices for scheduled switches.
  const scheduled = sub?.provider === 'paddle' && sub.environment === 'production' && told.when !== 'now';
  let next = told.next ? `${money(told.next.amount, told.next.currency)} ${per}` : null;
  if (scheduled && told.when === 'same') next = null;
  else if (scheduled && !told.quoted && told.next?.currency === 'EUR' && told.next.amount === PLANS[to]?.[interval]) {
    next += ` (US ${money(PLANS[to].us[interval], 'USD').replace(/^US/, '')} ${per} plus tax)`;
  }
  const at = told.nextAt ? day(told.nextAt) : null;
  if (told.when === 'same')
    return `You keep ${planName(to)}, ${often(interval)}. Nothing is charged now${at ? `; it renews on ${at}` : ''}${next ? ` at ${next}` : ''}.`;
  const name = `${planName(to)}, billed ${often(interval)},`;
  if (told.when === 'now') {
    const pay = told.due?.amount > 0 ? `You pay ${money(told.due.amount, told.due.currency)} now` : 'You pay nothing now';
    return `${name} starts at once. ${pay}${next ? `, then ${next}${at ? ` from ${at}` : ''}` : ''}.`;
  }
  return `${name} starts ${at ? `on ${at}` : 'at your next renewal'}${next ? `, at ${next}` : ''}. Until then you keep ${planName(sub.plan)}, billed ${often(sub.interval)}. Nothing is charged now.`;
}
