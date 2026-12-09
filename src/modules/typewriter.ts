export function initTypewriter(
  textEl: HTMLElement | null,
  phrases: readonly string[]
): () => void {
  if (!textEl || phrases.length === 0) return () => {};

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    textEl.textContent = phrases[0];
    return () => {};
  }

  let phraseIndex = 0;
  let charIndex = 0;
  let isDeleting = false;
  let timerId: number | undefined;

  const tick = () => {
    const currentPhrase = phrases[phraseIndex];
    textEl.textContent = currentPhrase.substring(0, charIndex);

    if (isDeleting) {
      charIndex--;
    } else {
      charIndex++;
    }

    let delay = isDeleting ? 50 : 95;
    if (!isDeleting && charIndex > currentPhrase.length) {
      charIndex = currentPhrase.length;
      delay = 2000;
      isDeleting = true;
    } else if (isDeleting && charIndex < 0) {
      charIndex = 0;
      isDeleting = false;
      phraseIndex = (phraseIndex + 1) % phrases.length;
      delay = 450;
    }

    timerId = window.setTimeout(tick, delay);
  };

  tick();

  return () => {
    if (timerId !== undefined) window.clearTimeout(timerId);
  };
}
