export function initCardTilt(): void {
  const supportsFineHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!supportsFineHover || prefersReducedMotion) return;

  const cards = document.querySelectorAll<HTMLElement>('.glass-card');
  const scrollContainer = document.getElementById('snap-container');
  const resetCallbacks: Array<() => void> = [];

  cards.forEach((card) => {
    let rect: DOMRect | null = null;
    let rafId = 0;
    let lastClientX = 0;
    let lastClientY = 0;

    const resetTilt = () => {
      if (!rect) return;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      rect = null;
      card.style.transition =
        'transform 0.45s cubic-bezier(0.25, 1, 0.5, 1), box-shadow 0.35s ease, border-color 0.35s ease';
      card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale(1)';
      window.setTimeout(() => {
        if (!rect) card.style.willChange = 'auto';
      }, 460);
    };
    resetCallbacks.push(resetTilt);

    const applyTilt = () => {
      rafId = 0;
      if (!rect) return;

      const x = lastClientX - rect.left;
      const y = lastClientY - rect.top;
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      const rotateX = -((y - centerY) / 32);
      const rotateY = (x - centerX) / 32;

      card.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale(0.985)`;
    };

    card.addEventListener('mouseenter', () => {
      rect = card.getBoundingClientRect();
      card.style.willChange = 'transform';
      card.style.transition = 'none';
    });

    card.addEventListener(
      'mousemove',
      (event: MouseEvent) => {
        if (!rect) rect = card.getBoundingClientRect();
        lastClientX = event.clientX;
        lastClientY = event.clientY;
        if (!rafId) {
          rafId = window.requestAnimationFrame(applyTilt);
        }
      },
      { passive: true }
    );

    card.addEventListener('mouseleave', resetTilt);
  });

  scrollContainer?.addEventListener(
    'scroll',
    () => {
      resetCallbacks.forEach((reset) => reset());
    },
    { passive: true }
  );
}
