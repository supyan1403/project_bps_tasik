// Scroll reveal: elemen fade + naik halus saat masuk viewport.
// Target: .section-head, .card, .stat, .step. Stagger per induk.
// Hormati prefers-reduced-motion (elemen langsung tampil).
(() => {
  const reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const targets = Array.from(document.querySelectorAll(
    '.section-head, .card, .stat, .step'
  ));

  if (!targets.length) return;
  if (reduceMotion) return; // biarkan tampil apa adanya

  // Kelompokkan per induk untuk stagger.
  const groups = new Map();
  for (const el of targets) {
    const parent = el.parentElement;
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent).push(el);
  }

  // Tandai reveal + delay stagger.
  for (const list of groups.values()) {
    list.forEach((el, i) => {
      el.classList.add('reveal');
      el.style.transitionDelay = (i * 0.08).toFixed(2) + 's';
    });
  }

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      // Toggle dua arah: masuk viewport → in-view, keluar → balik ke awal.
      e.target.classList.toggle('in-view', e.isIntersecting);
    }
  }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });

  for (const el of targets) io.observe(el);
})();