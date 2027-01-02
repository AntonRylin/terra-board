// The page to support Terra Board: the amount, the coin with its address, and the sparks.
// The payment link and the addresses stand in index.html, once each.
import { ROSE, burst, hearts } from './fireworks.js?v=1';

const $ = (id) => document.getElementById(id);
const again = (element, name) => {
  element.classList.remove(name);
  void element.offsetWidth;
  element.classList.add(name);
};

// ---- By card
const pay = $('pay');
const link = pay.getAttribute('href');
const amounts = [...document.querySelectorAll('[name="amount"]')];
const chosen = () => amounts.find((a) => a.checked).value;
const showAmount = () => {
  const euros = chosen();
  $('give').textContent = euros ? `Give €${euros}` : 'Choose an amount';
  // Stripe's page starts with this amount, in cents; it can still be changed there.
  pay.href = euros ? `${link}?prefilled_amount=${euros * 100}` : link;
};
amounts.forEach((a, i) => a.addEventListener('change', () => {
  showAmount();
  again($('give'), 'roll');
  burst(a.nextElementSibling, [0.4, 1, 2.2, 1][i]);
}));
// The browser may bring back the amount chosen before.
showAmount();
let stop = () => {};
const rest = () => { stop(); stop = () => {}; };
pay.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { rest(); stop = hearts(pay); } });
pay.addEventListener('pointerleave', rest);
addEventListener('pagehide', rest);
// The way to Stripe starts at once; the sparks fly while its page loads.
pay.addEventListener('click', () => burst(pay, 2.2, ROSE));

// ---- With crypto
const COINS = {
  btc: { net: 'Bitcoin network', uri: 'bitcoin:', warn: 'Send only Bitcoin to this address.' },
  eth: { net: 'Ethereum network', uri: '', warn: 'Send only ETH, and only on the Ethereum network.' },
  sol: { net: 'Solana network', uri: '', warn: 'Send only SOL, and only on the Solana network.' },
  usdc: { net: 'USDC on Base', uri: '', warn: 'Send only USDC, and only on the Base network. On another network it may not arrive.' },
};
const coins = [...document.querySelectorAll('.coins button')];
const showCoin = (button) => {
  const coin = COINS[button.dataset.coin];
  const { address } = button.dataset;
  coins.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  $('net').textContent = coin.net;
  $('address').textContent = address;
  $('net-warning').textContent = coin.warn;
  const qr = window.qrcode(0, 'M');
  qr.addData(coin.uri + address);
  qr.make();
  $('qr').innerHTML = qr.createSvgTag({ scalable: true, margin: 0 });
  said();
};
const copy = $('copy');
const word = copy.lastElementChild;
let timer = 0;
function said(text = 'Copy address') {
  clearTimeout(timer);
  word.textContent = text;
  copy.classList.toggle('done', text === 'Copied');
}
coins.forEach((b) => b.addEventListener('click', () => {
  if (b.getAttribute('aria-pressed') === 'true') return;
  showCoin(b);
  again(document.querySelector('.address'), 'turn');
}));
showCoin(coins[0]);
copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('address').textContent);
    said('Copied');
    burst(copy, 0.6);
  } catch {
    // No access to the clipboard: the address is marked, ready to copy by hand.
    getSelection().selectAllChildren($('address'));
    said('Copy the marked text');
  }
  timer = setTimeout(said, 2400);
});
