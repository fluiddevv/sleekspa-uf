/* Interactive background: a particle field that drifts with scroll (parallax by depth),
   reacts to the pointer (soft attraction + connecting lines) and glows where the user is. */
(function () {
  const cv = document.getElementById('bg'), ctx = cv.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W, H, dpr, pts = [];
  const mouse = { x: -9999, y: -9999, gx: 0, gy: 0, active: false };
  let lastY = window.scrollY, boost = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = W < 700 ? 50 : 105;
    pts = Array.from({ length: n }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25,
      z: Math.random() * .8 + .2
    }));
    mouse.gx = W / 2; mouse.gy = H / 2;
  }
  addEventListener('resize', resize); resize();

  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true; });
  addEventListener('pointerleave', () => { mouse.active = false; mouse.x = mouse.y = -9999; });
  document.addEventListener('mouseleave', () => { mouse.active = false; mouse.x = mouse.y = -9999; });

  function frame() {
    const dy = window.scrollY - lastY; lastY = window.scrollY;
    boost += (Math.min(Math.abs(dy), 60) / 60 - boost) * .08;
    ctx.clearRect(0, 0, W, H);

    mouse.gx += ((mouse.active ? mouse.x : W / 2) - mouse.gx) * .06;
    mouse.gy += ((mouse.active ? mouse.y : H / 2 + window.scrollY * 0 ) - mouse.gy) * .06;
    const g = ctx.createRadialGradient(mouse.gx, mouse.gy, 0, mouse.gx, mouse.gy, 380);
    g.addColorStop(0, 'rgba(201,168,122,' + (.10 + boost * .10) + ')');
    g.addColorStop(1, 'rgba(201,168,122,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    for (const p of pts) {
      p.y -= dy * p.z * .55;
      if (mouse.active) {
        const mx = mouse.x - p.x, my = mouse.y - p.y, d = Math.hypot(mx, my);
        if (d < 190 && d > 1) { const f = (1 - d / 190) * .05; p.vx += mx / d * f; p.vy += my / d * f; }
      }
      p.vx += (Math.random() - .5) * .01; p.vy += (Math.random() - .5) * .01;
      p.vx *= .97; p.vy *= .97;
      if (!reduce) { p.x += p.vx * (1 + boost * 3); p.y += p.vy * (1 + boost * 3); }
      if (p.x < -10) p.x = W + 10; else if (p.x > W + 10) p.x = -10;
      if (p.y < -10) p.y = H + 10; else if (p.y > H + 10) p.y = -10;
    }

    ctx.lineWidth = 1;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      for (let j = i + 1; j < pts.length; j++) {
        const b = pts[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 120) { ctx.strokeStyle = 'rgba(201,168,122,' + ((1 - d / 120) * .16) + ')'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      if (mouse.active) {
        const d = Math.hypot(a.x - mouse.x, a.y - mouse.y);
        if (d < 190) { ctx.strokeStyle = 'rgba(219,200,160,' + ((1 - d / 190) * .45) + ')'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke(); }
      }
    }
    for (const p of pts) {
      ctx.fillStyle = 'rgba(219,200,160,' + (.25 + p.z * .5) + ')';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.z * 1.8 + .4, 0, 6.2832); ctx.fill();
    }
    if (!reduce) requestAnimationFrame(frame);
  }
  frame();
  if (reduce) addEventListener('scroll', frame, { passive: true });
})();
