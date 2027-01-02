// The top menu (scripts/site-menu.mjs, menu.css). It opens without this script, as <details>;
// this closes it again and says "My account" to somebody who is signed in.
(() => {
  const bar = document.querySelector('.tb');
  if (!bar) return;
  const drops = [...bar.querySelectorAll('details')];
  const close = (except) => {
    for (const drop of drops) if (drop !== except) drop.open = false;
  };
  for (const drop of drops) {
    drop.addEventListener('toggle', () => drop.open && close(drop));
    // First of all: a window that opens from here gives the focus back to what had it, and the button is hidden by then.
    const button = drop.querySelector('summary');
    drop.addEventListener('click', (e) => e.target.closest('button') && button.focus(), true);
    drop.addEventListener('click', (e) => {
      if (e.target.closest('a, button')) drop.open = false;
    });
    drop.addEventListener('focusout', (e) => {
      if (e.relatedTarget && !drop.contains(e.relatedTarget)) drop.open = false;
    });
  }
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.tb details[open]')) close();
  });
  document.addEventListener('keydown', (e) => {
    const open = e.key === 'Escape' && drops.find((drop) => drop.open);
    if (!open) return;
    open.open = false;
    open.querySelector('summary').focus();
  });

  // Only a hint: Pricing checks the session before it shows anything of the account.
  const word = () => {
    let known = false;
    try {
      const saved = JSON.parse(localStorage.getItem('terra-account'));
      known = !!(saved?.access && saved?.refresh);
    } catch {}
    for (const link of bar.querySelectorAll('[data-account]')) link.textContent = known ? 'My account' : 'Sign in';
  };
  word();
  addEventListener('pageshow', (e) => {
    word();
    if (e.persisted) close();
  });
  addEventListener('storage', word);
})();
