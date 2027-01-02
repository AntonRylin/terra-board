// The pop-up "Use your boards in Claude" on the home page, when someone presses Claude in the part about
// AI. It does not come by itself: the page shows the same thing in a part of its own (.co-band).
(() => {
  const box = document.getElementById('claude-offer');
  const chip = document.querySelector('.co-open');
  if (!box?.showModal) return;
  const open = () => {
    if (box.open) return;
    box.showModal();
    box.focus({ preventScroll: true }); // Not a ring around the ✕.
  };
  chip?.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    open();
  });
  box.addEventListener('click', (e) => {
    if (e.target === box) {
      // A press beside the card.
      const r = box.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) box.close();
    } else if (e.target.closest('[data-close], .co-add')) box.close();
  });
})();

// The picture on the page plays once it is on the screen.
(() => {
  const at = document.querySelector('.co-band');
  if (!at || !window.IntersectionObserver) return;
  at.classList.add('co-wait');
  const watch = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      at.classList.remove('co-wait');
      watch.disconnect();
    },
    { threshold: 0.35 },
  );
  watch.observe(at);
})();
