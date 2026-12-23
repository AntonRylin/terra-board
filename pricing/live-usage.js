import { planButton } from '../plan-text.js?v=2026-12-21c';

// The same reset order as cloud/live/src/ledger.mjs. Only account-wide limits
// are shown here. A guest's share of another person's board is independent.
export function liveNotice(live) {
  if (!live) return null;
  const high = Math.max(live.day, live.month);
  if (high < 70) return null;
  if (high < 100)
    return {
      warning: high + (live.day >= live.month ? '% used today' : '% used this month'),
    };
  return live.month >= 100
    ? { title: 'Monthly live limit reached', reset: live.monthReset }
    : { title: 'Daily live limit reached', reset: live.dayReset };
}

export function canUpgradeLive(offer) {
  const sub = offer?.subscription;
  return (
    offer?.plan === 'basic' &&
    (!sub || (sub.plan === 'basic' && sub.provider !== 'apple' && !sub.late)) &&
    !!planButton('pro', sub?.interval ?? 'month', { signedIn: true, offer }).does
  );
}
