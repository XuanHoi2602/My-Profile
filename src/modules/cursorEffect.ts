interface TrailPoint {
  x: number;
  y: number;
  bornAt: number;
}

const MAX_TRAIL_POINTS = 42;
const TRAIL_LIFETIME_MS = 350;

export function initCursorEffect(): void {
  const supportsFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!supportsFinePointer || prefersReducedMotion) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'cursor-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
  if (!ctx) return;

  let width = window.innerWidth;
  let height = window.innerHeight;

  // Dùng 1x CSS pixel cho vệt neon mềm — giảm 4 lần số pixel phải vẽ trên màn hình HiDPI
  const resize = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;
  };
  resize();
  window.addEventListener('resize', resize, { passive: true });

  const trail: TrailPoint[] = [];
  let rafId = 0;
  let prevDirty: { x: number; y: number; w: number; h: number } | null = null;

  const ensureLoop = () => {
    if (!rafId && !document.hidden) {
      rafId = window.requestAnimationFrame(render);
    }
  };

  const render = (now: number) => {
    rafId = 0;
    if (document.hidden) return;

    // Chỉ xóa vùng dirty của frame trước thay vì clear toàn bộ màn hình
    if (prevDirty) {
      ctx.clearRect(prevDirty.x, prevDirty.y, prevDirty.w, prevDirty.h);
      prevDirty = null;
    }

    while (trail.length > 0 && now - trail[0].bornAt > TRAIL_LIFETIME_MS) {
      trail.shift();
    }

    if (trail.length > 1) {
      let minX = width;
      let minY = height;
      let maxX = 0;
      let maxY = 0;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Không dùng ctx.shadowBlur (rất nặng GPU) — mô phỏng ánh sáng neon bằng 3 lớp nét chồng mượt
      for (let i = 1; i < trail.length; i++) {
        const p0 = trail[i - 1];
        const p1 = trail[i];
        const pNext = trail[Math.min(i + 1, trail.length - 1)];

        const prevMidX = i === 1 ? p0.x : (p0.x + p1.x) * 0.5;
        const prevMidY = i === 1 ? p0.y : (p0.y + p1.y) * 0.5;
        const midX = (p1.x + pNext.x) * 0.5;
        const midY = (p1.y + pNext.y) * 0.5;

        if (prevMidX < minX) minX = prevMidX;
        if (prevMidY < minY) minY = prevMidY;
        if (prevMidX > maxX) maxX = prevMidX;
        if (prevMidY > maxY) maxY = prevMidY;
        if (p1.x < minX) minX = p1.x;
        if (p1.y < minY) minY = p1.y;
        if (p1.x > maxX) maxX = p1.x;
        if (p1.y > maxY) maxY = p1.y;
        if (midX < minX) minX = midX;
        if (midY < minY) minY = midY;
        if (midX > maxX) maxX = midX;
        if (midY > maxY) maxY = midY;

        const posProgress = i / (trail.length - 1);
        const ageLife = Math.max(0, 1 - (now - p1.bornAt) / TRAIL_LIFETIME_MS);
        const intensity = posProgress * ageLife;
        if (intensity <= 0.015) continue;

        ctx.beginPath();
        ctx.moveTo(prevMidX, prevMidY);
        ctx.quadraticCurveTo(p1.x, p1.y, midX, midY);

        // Lớp 1: Quầng sáng neon rộng
        ctx.strokeStyle = `rgba(45, 212, 191, ${(intensity * 0.14).toFixed(3)})`;
        ctx.lineWidth = intensity * 16;
        ctx.stroke();

        // Lớp 2: Thân neon cyan-teal
        ctx.strokeStyle = `rgba(94, 234, 212, ${(intensity * 0.45).toFixed(3)})`;
        ctx.lineWidth = intensity * 6;
        ctx.stroke();

        // Lớp 3: Lõi sáng trắng sắc nét
        ctx.strokeStyle = `rgba(236, 254, 255, ${(intensity * 0.92).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.6, intensity * 2.1);
        ctx.stroke();
      }

      ctx.restore();

      const pad = 24;
      const dx = Math.max(0, Math.floor(minX - pad));
      const dy = Math.max(0, Math.floor(minY - pad));
      const dw = Math.min(width - dx, Math.ceil(maxX - minX + pad * 2));
      const dh = Math.min(height - dy, Math.ceil(maxY - minY + pad * 2));
      if (dw > 0 && dh > 0) {
        prevDirty = { x: dx, y: dy, w: dw, h: dh };
      }
    }

    // Dừng hoàn toàn vòng lặp khi đứng yên (0% CPU/GPU)
    if (trail.length > 0) {
      rafId = window.requestAnimationFrame(render);
    }
  };

  window.addEventListener(
    'mousemove',
    (e: MouseEvent) => {
      const now = performance.now();
      const prev = trail[trail.length - 1];

      if (prev) {
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 2) return;

        if (dist > 18) {
          const steps = Math.min(3, Math.floor(dist / 16));
          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            trail.push({
              x: prev.x + dx * t,
              y: prev.y + dy * t,
              bornAt: now - (1 - t) * 14
            });
          }
        }
      }

      trail.push({ x: e.clientX, y: e.clientY, bornAt: now });
      while (trail.length > MAX_TRAIL_POINTS) {
        trail.shift();
      }

      ensureLoop();
    },
    { passive: true }
  );

  window.addEventListener('mouseleave', ensureLoop, { passive: true });
}
