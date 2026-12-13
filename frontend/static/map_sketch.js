// Animasi "sketch" peta hero: peta tergambar tiap kali peta masuk viewport.
// Dipicu IntersectionObserver pada .map-card (bukan .hero) agar tetap berjalan
// setelah peta dipindahkan ke section terpisah di mobile (map_layout.js).
// Durasi animasi diatur di CSS (2.5s).
(() => {
  const card = document.querySelector('.hero .map-card') ||
               document.querySelector('#map-section .map-card');
  if (!card) return;
  const map = card.querySelector('.map-svg');
  if (!map) return;

  const reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) {
    card.classList.add('in-view');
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

  // Setiap kali peta masuk viewport, mainkan ulang animasi.
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        // Reset lalu picu agar pengulangan animasi terdeteksi.
        card.classList.remove('in-view');
        // Paksa reflow supaya pengulangan animasi terdeteksi.
        void map.getBoundingClientRect();
        playSketch();
        card.classList.add('in-view');
      } else {
        card.classList.remove('in-view');
      }
    }
  }, { threshold: 0.35 });

  io.observe(card);

  // --- Tooltip custom peta (menggantikan <title> bawaan) ---
  const tip = card.querySelector('.map-tip');
  if (tip) {
    // Saat tap di layar sentuh, tooltip harus MENETAP (ter-pin) sampai
    // pengguna tap wilayah lain / tap lagi — pointerenter/leave saja tidak
    // andal di HP karena langsung hilang saat jari diangkat.
    let pinned = false;
    let activePath = null;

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
    const pin = (path, x, y) => {
      // Tap kedua di wilayah yang sama = tutup tooltip.
      if (pinned && activePath === path) {
        pinned = false;
        activePath = null;
        hide();
        return;
      }
      pinned = true;
      activePath = path;
      show(path, x, y);
    };
    const unpin = () => {
      if (!pinned) return;
      pinned = false;
      activePath = null;
      hide();
    };

    paths.forEach((path) => {
      // Hover: khusus mouse (desktop). Layar sentuh memakai tap di bawah.
      path.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse') show(path, e.clientX, e.clientY);
      });
      path.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'mouse' && !pinned) show(path, e.clientX, e.clientY);
      });
      // Tooltip yang ter-pin tidak boleh hilang saat sentuhan dilepas.
      path.addEventListener('pointerleave', () => {
        if (!pinned) hide();
      });
      // Tap / klik wilayah = tampilkan dan tahan tooltip.
      path.addEventListener('click', (e) => {
        pin(path, e.clientX, e.clientY);
        e.stopPropagation(); // cegah document-click langsung menutupnya
      });
    });

    // Tap/klik di luar wilayah peta → tutup tooltip yang ter-pin.
    document.addEventListener('click', unpin);
  }
})();