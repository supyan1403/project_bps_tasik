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

  // --- Tooltip custom peta (menggantikan <title> bawaan) ---
  const tip = hero.querySelector('.map-tip');
  if (tip) {
    const show = (path, x, y) => {
      const name = path.dataset.name || '';
      const raw = path.dataset.value;
      const val = (raw !== undefined && raw !== '' && raw !== 'None') ? raw : null;
      tip.innerHTML = `<b>${name}</b><span>${val !== null ? val + ' jiwa/km²' : 'Data tidak tersedia'}</span>`;
      tip.classList.add('show');
      tip.setAttribute('aria-hidden', 'false');
      // Posisi di atas kursor, dijaga agar tak keluar layar.
      const pad = 14;
      const r = tip.getBoundingClientRect();
      let left = x + pad;
      let top = y + pad;
      if (left + r.width > window.innerWidth - 8) left = x - r.width - pad;
      if (top + r.height > window.innerHeight - 8) top = y - r.height - pad;
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    };
    const hide = () => {
      tip.classList.remove('show');
      tip.setAttribute('aria-hidden', 'true');
    };
    paths.forEach((path) => {
      path.addEventListener('pointerenter', (e) => show(path, e.clientX, e.clientY));
      path.addEventListener('pointermove', (e) => show(path, e.clientX, e.clientY));
      path.addEventListener('pointerleave', hide);
    });
  }
})();