interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  hue: number;
  alpha: number;
  decay: number;
}

interface TrailPoint {
  x: number;
  y: number;
  hue: number;
  age: number;
}

const MAX_PARTICLES = 90;
const MAX_TRAIL_POINTS = 18;

export function initCursorEffect(): void {
  const supportsFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!supportsFinePointer || prefersReducedMotion) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'cursor-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const resize = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize, { passive: true });

  const particles: Particle[] = [];
  const trail: TrailPoint[] = [];
  let hue = 170;
  let lastX = -999;
  let lastY = -999;
  let rafId = 0;

  const spawnParticles = (x: number, y: number, count: number, speedScale = 1) => {
    for (let i = 0; i < count; i++) {
      if (particles.length >= MAX_PARTICLES) particles.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.4 + Math.random() * 1.8) * speedScale;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.25,
        size: 1.8 + Math.random() * 2.8,
        hue: (hue + (Math.random() * 50 - 25) + 360) % 360,
        alpha: 0.95,
        decay: 0.022 + Math.random() * 0.02
      });
    }
  };

  const ensureLoop = () => {
    if (!rafId && !document.hidden) {
      rafId = window.requestAnimationFrame(render);
    }
  };

  const render = () => {
    rafId = 0;
    if (document.hidden) return;

    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';

    // Vẽ dải ánh sáng cầu vồng mượt theo con trỏ
    for (let i = 0; i < trail.length; i++) {
      trail[i].age += 1;
    }
    while (trail.length > 0 && trail[0].age > MAX_TRAIL_POINTS) {
      trail.shift();
    }

    if (trail.length > 1) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < trail.length; i++) {
        const p0 = trail[i - 1];
        const p1 = trail[i];
        const progress = i / trail.length;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = `hsla(${p1.hue}, 95%, 65%, ${(progress * 0.55).toFixed(3)})`;
        ctx.lineWidth = progress * 5.5;
        ctx.stroke();
      }
    }

    // Vẽ các hạt sáng lấp lánh
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.97;
      p.vy *= 0.97;
      p.alpha -= p.decay;

      if (p.alpha <= 0.02) {
        particles.splice(i, 1);
        continue;
      }

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.alpha, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue}, 100%, 70%, ${p.alpha.toFixed(3)})`;
      ctx.shadowColor = `hsl(${p.hue}, 100%, 60%)`;
      ctx.shadowBlur = 8;
      ctx.fill();
    }

    ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'source-over';

    // Tự dừng vòng lặp khi đứng yên và toàn bộ hạt đã tắt (0% CPU khi idle)
    if (particles.length > 0 || trail.length > 0) {
      rafId = window.requestAnimationFrame(render);
    }
  };

  window.addEventListener(
    'mousemove',
    (e: MouseEvent) => {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      const dist = Math.hypot(dx, dy);

      hue = (hue + Math.min(dist * 0.35, 8)) % 360;
      lastX = e.clientX;
      lastY = e.clientY;

      trail.push({ x: e.clientX, y: e.clientY, hue, age: 0 });
      if (trail.length > MAX_TRAIL_POINTS) trail.shift();

      if (dist > 4) {
        spawnParticles(e.clientX, e.clientY, dist > 25 ? 2 : 1, 0.85);
      }
      ensureLoop();
    },
    { passive: true }
  );

  window.addEventListener(
    'mousedown',
    (e: MouseEvent) => {
      hue = (hue + 35) % 360;
      spawnParticles(e.clientX, e.clientY, 14, 1.8);
      ensureLoop();
    },
    { passive: true }
  );
}
