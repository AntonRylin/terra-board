import { day, planName, yourPlan } from '../plan-text.js?v=2026-12-21c';

// The payment provider can accept a request before the subscription changes.
// Only the server's matching entitlement can turn a pending change into success.
export function changeResult(offer, wanted, when) {
  const sub = offer?.subscription;
  if (
    !sub ||
    sub.status !== 'active' ||
    sub.late ||
    !sub.renews ||
    !['paddle', 'stripe'].includes(sub.provider)
  )
    return null;
  const name = planName(wanted.plan);
  const cycle = wanted.interval === 'year' ? 'yearly' : 'monthly';
  if (when === 'renewal') {
    if (sub.nextPlan !== wanted.plan || sub.nextInterval !== wanted.interval) return null;
    const at = sub.periodEnd ? 'on ' + day(sub.periodEnd) : 'at your next renewal';
    return {
      title: 'Plan change scheduled',
      text: `You keep ${planName(sub.plan)} until ${name} starts ${at}, billed ${cycle}. No charge for this change today.`,
    };
  }
  if (
    !['now', 'same'].includes(when) ||
    offer.plan !== wanted.plan ||
    sub.plan !== wanted.plan ||
    sub.interval !== wanted.interval ||
    (sub.nextPlan && (sub.nextPlan !== wanted.plan || sub.nextInterval !== wanted.interval))
  )
    return null;
  return {
    title: when === 'same' ? `You’re keeping ${name}` : `You have ${name}`,
    text: [`Billed ${cycle}.`, yourPlan(offer, null).text].filter(Boolean).join(' '),
  };
}
