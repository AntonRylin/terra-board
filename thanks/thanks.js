// After the payment. Only the server's answer says that a plan is on (the shop tells it within
// seconds), so the page asks until it does, for two minutes.
import { planMark } from '../plan-motion.js?v=1';
import { Account, cloudFor } from '../account.js';
import { planName, yourPlan } from '../plan-text.js';

const title = document.getElementById('title');
const text = document.getElementById('text');
const mark = planMark();
const account = new Account({
  cloud: cloudFor(new URL(location.href), sessionStorage),
  store: localStorage,
  flow: sessionStorage,
});
// The terraboard:// link is for the computer apps.
const touchMac = /^mac/i.test(navigator.platform) && navigator.maxTouchPoints > 1;
if (/Android|iPhone|iPad|iPod/.test(navigator.userAgent) || touchMac) document.getElementById('open-app').hidden = true;

async function watch() {
  if (!account.session) return;
  title.before(mark);
  const panel = title.parentElement;
  panel.classList.add('pending');
  title.textContent = 'Confirming your plan…';
  // If confirmation takes longer, explain what to do and restore navigation.
  const slow = setTimeout(() => {
    panel.classList.remove('pending');
    text.textContent = 'We’re still checking your payment. You don’t need to pay again.';
  }, 10_000);
  const until = Date.now() + 120_000;
  let signedOut = false;
  while (Date.now() < until) {
    let offer = null;
    let timer;
    try {
      // A stalled connection must still reach the slow-payment message.
      offer = await Promise.race([
        account.offer(),
        new Promise((resolve) => { timer = setTimeout(() => resolve(null), until - Date.now()); }),
      ]);
    } catch (e) {
      if (e.code === 'sign_in') {
        signedOut = true;
        break;
      }
    } finally {
      clearTimeout(timer);
    }
    if (!account.current()) break;
    const sub = offer?.subscription;
    if (sub?.status === 'active' && !sub.late && ['paddle', 'stripe'].includes(sub.provider)
        && ['basic', 'pro'].includes(sub.plan) && offer.plan === sub.plan) {
      clearTimeout(slow);
      panel.classList.remove('pending');
      panel.classList.add('confirmed');
      title.textContent = `You have ${planName(offer.subscription.plan)}.`;
      text.textContent = `${yourPlan(offer, null).text} Your receipt comes by email.`.trim();
      return;
    }
    await new Promise((next) => setTimeout(next, Math.min(3000, until - Date.now())));
  }
  clearTimeout(slow);
  panel.classList.remove('pending');
  mark.remove();
  title.textContent = 'Check your plan';
  if (signedOut || !account.current() || !account.session) {
    text.textContent = 'Sign in with the account you used for payment to see your plan.';
    return;
  }
  text.textContent =
    'Your payment is taking longer than usual to arrive. Your plan turns on by itself once it does. If it isn’t there in an hour, write to support@terraboard.app.';
}
void watch();
