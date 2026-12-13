// Parallax hero: layer dekoratif bergerak beda kecepatan saat halaman di-scroll,
// memberi kesan kedalaman. Hanya transform (tanpa layout) + rAF, ringan.
// Dihormati prefers-reduced-motion: kalau user minta kurangi gerak, nonaktif.
(() => {
  const hero = document.querySelector('.hero');
  if (!hero) return;

  const reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) return;

  // Layer yang digeser + faktor kecepatannya (negatif = bergerak lambat/absolut).
  // Catatan: .map-card tidak menjadi layer parallax karena pada layar
  // ≤980px peta berada di luar hero (section terpisah, map_layout.js) —
  // transform dari parallax bisa membuatnya "melayang" tidak pada tempatnya.
  const layers = [
    { el: hero.querySelector('.hero-nodes'), speed: 0.18 },
  ].filter(l => l.el);

  if (!layers.length) return;

  let ticking = false;

  const update = () => {
    const y = window.scrollY || window.pageYOffset;
    // Batasi geser maksimal agar tidak "lepas" dari hero.
    const max = hero.offsetHeight || 0;
    const clamped = Math.min(y, max);
    for (const { el, speed } of layers) {
      const shift = clamped * speed;
      el.style.transform = `translate3d(0, ${shift.toFixed(2)}px, 0)`;
    }
    ticking = false;
  };

  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(update);
  };

  // will-change supaya browser siapkan layer komposit.
  for (const { el } of layers) el.style.willChange = 'transform';

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  update();
})();