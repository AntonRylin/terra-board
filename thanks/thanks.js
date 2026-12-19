// After the payment. Only the server's answer says that a plan is on (the shop tells it within
// seconds), so the page asks until it does, for two minutes.
import { Account, cloudFor } from '../account.js';
import { planName, yourPlan } from '../plan-text.js';

const title = document.getElementById('title');
const text = document.getElementById('text');
const wait = document.getElementById('wait');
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
  wait.hidden = false;
  const until = Date.now() + 120_000;
  while (Date.now() < until) {
    let offer = null;
    try {
      offer = await account.offer();
    } catch (e) {
      // Signed out meanwhile: what the page says without an account stays.
      if (e.code === 'sign_in') return void (wait.hidden = true);
    }
    if (offer?.subscription && !offer.subscription.late) {
      wait.hidden = true;
      title.textContent = `You have ${planName(offer.subscription.plan)}.`;
      text.textContent = `${yourPlan(offer, null).text} Your receipt comes by email.`.trim();
      return;
    }
    await new Promise((next) => setTimeout(next, 3000));
  }
  wait.hidden = true;
  text.textContent =
    'Your payment is taking longer than usual to arrive. Your plan turns on by itself once it does. If it isn’t there in an hour, write to support@terraboard.app.';
}
void watch();
