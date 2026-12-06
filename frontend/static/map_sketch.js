// Animasi "sketch" peta hero: peta tergambar tiap kali hero masuk viewport.
// Dipicu IntersectionObserver pada .hero; durasi animasi diatur di CSS (2.5s).
(() => {
  const hero = document.querySelector('.hero');
  if (!hero) return;
  const map = hero.querySelector('.map-svg');
  if (!map) return;

  const reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) {
    hero.classList.add('in-view');
    return;
  }

  const paths = Array.from(map.querySelectorAll('path'));

  // Tiap garis menggambar dengan jeda/durasi acak, jadi tidak semua
  // bergambar bersamaan tapi berangsur seperti coretan tangan.
  const rand = (min, max) => min + Math.random() * (max - min);
  const playSketch = () => {
    paths.forEach((path, i) => {
      const delay = i * 0.08 + Math.random() * 0.25;
      path.style.setProperty('--sketch-delay', `${delay.toFixed(2)}s`);
      path.style.setProperty('--sketch-duration', `${rand(1.0, 1.8).toFixed(2)}s`);
      path.style.setProperty('--sketch-width', rand(1.2, 1.8).toFixed(2) + 'px');
    });
  };

  // Setiap kali hero masuk viewport, mainkan ulang animasi.
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        // Reset lalu picu agar animasi berjalan tiap kali masuk.
        hero.classList.remove('in-view');
        // Paksa reflow supaya pengulangan animasi terdeteksi.
        void map.getBoundingClientRect();
        playSketch();
        hero.classList.add('in-view');
      } else {
        hero.classList.remove('in-view');
      }
    }
  }, { threshold: 0.35 });

  io.observe(hero);
})();