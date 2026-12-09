import { CHARACTER_SPRITES, type CharacterSprite } from '../data/sprites';

interface LoadedSprite {
  config: CharacterSprite;
  image: HTMLImageElement;
}

const CANVAS_WIDTH = 140;
const CANVAS_HEIGHT = 120;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Không thể tải sprite: ${url}`));
    img.src = url;
  });
}

export function initSpriteCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Thiết lập kích thước Canvas 1 lần duy nhất thay vì reset liên tục mỗi frame
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  ctx.imageSmoothingEnabled = false;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Preload tất cả sprite sheet song song để không bao giờ bị nháy trắng khi chuyển nhân vật
  Promise.all(
    CHARACTER_SPRITES.map(async (config): Promise<LoadedSprite | null> => {
      try {
        const image = await loadImage(config.url);
        return { config, image };
      } catch (err) {
        console.warn(err);
        return null;
      }
    })
  ).then((results) => {
    const loaded = results.filter((item): item is LoadedSprite => item !== null);
    if (loaded.length === 0) return;

    let spriteIndex = 0;
    let frameIndex = 0;
    let lastTimestamp = 0;
    let accumulator = 0;
    let rafId = 0;

    const drawFrame = () => {
      const current = loaded[spriteIndex];
      const frame = current.config.frames[frameIndex];

      // Giữ tỉ lệ gốc & tự động thu nhỏ nếu khung aura quá lớn so với canvas
      const fitScale = Math.min(
        current.config.scale,
        CANVAS_WIDTH / frame.w,
        CANVAS_HEIGHT / frame.h
      );

      const drawW = Math.round(frame.w * fitScale);
      const drawH = Math.round(frame.h * fitScale);
      // Căn giữa theo chiều ngang và bám đáy (chân nhân vật đứng cố định trên mặt đất)
      const destX = Math.round((CANVAS_WIDTH - drawW) / 2);
      const destY = CANVAS_HEIGHT - drawH;

      ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        current.image,
        frame.x,
        frame.y,
        frame.w,
        frame.h,
        destX,
        destY,
        drawW,
        drawH
      );
    };

    drawFrame();
    if (prefersReducedMotion) return;

    const loop = (timestamp: number) => {
      if (document.hidden) {
        lastTimestamp = 0;
        rafId = window.requestAnimationFrame(loop);
        return;
      }

      if (lastTimestamp === 0) lastTimestamp = timestamp;
      const delta = Math.min(timestamp - lastTimestamp, 250);
      lastTimestamp = timestamp;
      accumulator += delta;

      const stepMs = loaded[spriteIndex].config.frameDurationMs;
      if (accumulator >= stepMs) {
        accumulator %= stepMs;
        frameIndex++;
        if (frameIndex >= loaded[spriteIndex].config.frames.length) {
          frameIndex = 0;
          spriteIndex = (spriteIndex + 1) % loaded.length;
        }
        drawFrame();
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);

    window.addEventListener('beforeunload', () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    });
  });
}
