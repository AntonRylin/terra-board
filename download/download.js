// The visitor's own computer or phone leads the Download page (download.css shows its part and leaves it out
// of the tiles). In the head and without defer, so the page never shows Windows first and then changes.
// Without this script the page leads with Windows and lists the rest. site.js asks the same way on the homepage.
(() => {
  const ua = navigator.userAgent;
  const platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
  // iPads ask for the desktop site and say "Mac"; their touch screen gives them away.
  const onMac = /^mac/i.test(platform);
  const ios = /iPhone|iPad|iPod/.test(ua) || (onMac && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const guess = onMac ? 'mac' : /Linux|X11/.test(platform) && !android ? 'linux' : 'win';
  document.documentElement.dataset.device = ios ? 'ios' : android ? 'android' : guess;
})();

addEventListener('DOMContentLoaded', () => {
  // On a phone: what works on it first, in the two wide tiles, then the three computers.
  if (/^(ios|android)$/.test(document.documentElement.dataset.device)) {
    const tiles = document.querySelector('.tiles');
    for (const os of ['web', 'ios', 'android', 'win', 'mac', 'linux']) {
      const tile = tiles.querySelector('[data-os="' + os + '"]');
      tile.classList.toggle('wide-tile');
      tiles.append(tile);
    }
  }
  // The newest version, and the newest release with a Mac file (it is added by hand, so the newest can lack it).
  // What is written in the page is the fallback; publishing writes the current ones into it.
  if (!window.fetch) return;
  fetch('https://api.github.com/repos/AntonRylin/terra-board/releases?per_page=20', {
    headers: { Accept: 'application/vnd.github+json' },
  })
    .then((r) => (r.ok ? r.json() : []))
    .then((all) => {
      const releases = all.filter((r) => !r.draft && !r.prerelease && /^v\d+\.\d+\.\d+$/.test(String(r.tag_name)));
      const newest = releases[0];
      const mac = releases.find((r) => (r.assets || []).some((a) => a.name === 'Terra-Board-mac-arm64.dmg'));
      for (const label of newest ? document.querySelectorAll('.latest-version') : []) {
        label.textContent = 'Version ' + newest.tag_name.slice(1) + ' · What’s new';
        label.href = newest.html_url;
      }
      for (const link of mac ? document.querySelectorAll('[data-mac-file]') : [])
        link.href =
          'https://github.com/AntonRylin/terra-board/releases/download/' + mac.tag_name + '/Terra-Board-mac-arm64.dmg';
    })
    .catch(() => {});
});
