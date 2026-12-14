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
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;

  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  ctx.imageSmoothingEnabled = false;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    let timerId = 0;
    let isVisible = true;

    const drawFrame = () => {
      const current = loaded[spriteIndex];
      const frame = current.config.frames[frameIndex];

      const fitScale = Math.min(
        current.config.scale,
        CANVAS_WIDTH / frame.w,
        CANVAS_HEIGHT / frame.h
      );

      const drawW = Math.round(frame.w * fitScale);
      const drawH = Math.round(frame.h * fitScale);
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

    const stopLoop = () => {
      if (timerId) {
        window.clearTimeout(timerId);
        timerId = 0;
      }
    };

    const scheduleNext = () => {
      if (prefersReducedMotion || document.hidden || !isVisible || timerId) return;
      const stepMs = loaded[spriteIndex].config.frameDurationMs;
      timerId = window.setTimeout(() => {
        timerId = 0;
        if (document.hidden || !isVisible) return;
        frameIndex++;
        if (frameIndex >= loaded[spriteIndex].config.frames.length) {
          frameIndex = 0;
          spriteIndex = (spriteIndex + 1) % loaded.length;
        }
        drawFrame();
        scheduleNext();
      }, stepMs);
    };

    drawFrame();
    if (prefersReducedMotion) return;

    if (typeof IntersectionObserver !== 'undefined') {
      const obs = new IntersectionObserver(
        (entries) => {
          isVisible = entries[0]?.isIntersecting ?? true;
          if (isVisible && !document.hidden) {
            scheduleNext();
          } else {
            stopLoop();
          }
        },
        { threshold: 0.05 }
      );
      obs.observe(canvas);
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopLoop();
      } else if (isVisible) {
        scheduleNext();
      }
    });

    scheduleNext();

    window.addEventListener('beforeunload', stopLoop);
  });
}
