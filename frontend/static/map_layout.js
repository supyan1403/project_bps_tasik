// Layout peta responsif: pada layar ≤980px peta dipindahkan keluar dari hero
// ke section terpisah di bawahnya (#map-section); pada layar lebih besar
// peta dikembalikan ke dalam hero (kolom kanan). Pemindahan dilakukan dengan
// memindahkan node DOM yang sama (bukan menyalin), sehingga tooltip, event
// hover, dan state animasi peta tetap hidup dan tidak terduplikasi.
(() => {
  const card = document.querySelector('.hero .map-card') ||
               document.querySelector('#map-section .map-card');
  const section = document.getElementById('map-section');
  const heroVisual = document.querySelector('.hero .hero-visual');
  if (!card || !section || !heroVisual) return;

  const MOBILE_MAX = 980;
  let isMobile = null; // null = belum ditentukan (pertama kali)

  const place = () => {
    const nowMobile = window.innerWidth <= MOBILE_MAX;
    if (nowMobile === isMobile) return;
    isMobile = nowMobile;
    if (isMobile) {
      section.appendChild(card);       // peta jadi section sendiri di bawah hero
    } else {
      heroVisual.appendChild(card);    // kembali ke kolom kanan hero
    }
  };

  place();
  // Debounce ringan agar resize tidak memicu pemindahan berulang-ulang.
  let t = null;
  window.addEventListener('resize', () => {
    if (t) clearTimeout(t);
    t = setTimeout(place, 120);
  }, { passive: true });
})();
