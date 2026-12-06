// Latar nodes animasi untuk hero SIPEDAS (Vanilla JS, tanpa loop di file lain).
// Warna mengikuti sistem biru BPS: garis #2563eb, aksen #0ea5e9.
(() => {
  const canvas = document.getElementById('sipedas-nodes-bg');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const CONFIG = {
    nodeCount: 62,
    maxDistance: 220,
    mouseRadius: 190,
    speed: 0.50,
    lineColor: '37, 99, 235',   // #2563eb
    accentColor: '14, 165, 233' // #0ea5e9
  };

  const reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let width = 0, height = 0;
  const mouse = { x: null, y: null };

  function resize() {
    const parent = canvas.parentElement || document.body;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = parent.clientWidth;
    height = parent.clientHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);

  const nodes = Array.from({ length: CONFIG.nodeCount }, () => {
    const angle = Math.random() * Math.PI * 2;
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
      baseSpeed: 0.35 + Math.random() * 0.65,
      radius: Math.random() * 2 + 1.8,
      isAccent: Math.random() > 0.78
    };
  });

  window.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
  });
  window.addEventListener('mouseleave', () => { mouse.x = null; mouse.y = null; });

  function draw() {
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];

      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < CONFIG.maxDistance) {
          ctx.beginPath();
          ctx.strokeStyle = `rgba(${CONFIG.lineColor}, ${((1 - dist / CONFIG.maxDistance) * 0.25).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      if (mouse.x !== null && mouse.y !== null) {
        const distMouse = Math.hypot(a.x - mouse.x, a.y - mouse.y);
        if (distMouse < CONFIG.mouseRadius) {
          ctx.beginPath();
          ctx.strokeStyle = `rgba(${CONFIG.accentColor}, ${((1 - distMouse / CONFIG.mouseRadius) * 0.38).toFixed(3)})`;
          ctx.lineWidth = 1.25;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.stroke();
        }
      }

      ctx.beginPath();
      ctx.arc(a.x, a.y, a.radius, 0, Math.PI * 2);
      ctx.fillStyle = a.isAccent ? `rgba(${CONFIG.accentColor}, 0.85)` : `rgba(${CONFIG.lineColor}, 0.48)`;
      ctx.fill();
    }
  }

  function animate() {
    for (const a of nodes) {
      const vel = a.baseSpeed * CONFIG.speed * 1.6;
      a.x += a.dirX * vel;
      a.y += a.dirY * vel;

      if (a.x <= 0 || a.x >= width) a.dirX *= -1;
      if (a.y <= 0 || a.y >= height) a.dirY *= -1;
    }
    draw();
    requestAnimationFrame(animate);
  }

  if (reduceMotion) {
    // Hormati preferensi gerak: gambar satu frame statis, tanpa loop.
    draw();
  } else {
    animate();
  }
})();