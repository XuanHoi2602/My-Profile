interface ScrollNavigationOptions {
  container: HTMLElement | null;
  progressBar: HTMLElement | null;
  overlay?: HTMLElement | null;
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

function canInnerElementScroll(target: EventTarget | null, deltaY: number, boundary: HTMLElement): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== boundary) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    const isScrollable = (overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 1;

    if (isScrollable) {
      const atTop = node.scrollTop <= 0;
      const atBottom = node.scrollTop + node.clientHeight >= node.scrollHeight - 1;
      if ((deltaY < 0 && !atTop) || (deltaY > 0 && !atBottom)) {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

export function initScrollNavigation({
  container,
  progressBar,
  overlay
}: ScrollNavigationOptions): void {
  if (!container) return;

  const sections = Array.from(container.querySelectorAll<HTMLElement>('.snap-section[data-section]'));
  if (sections.length === 0) return;

  const navLinks = Array.from(document.querySelectorAll<HTMLElement>('[data-nav-section]'));
  const dotButtons = Array.from(document.querySelectorAll<HTMLElement>('[data-dot-section]'));
  const scrollTriggers = Array.from(document.querySelectorAll<HTMLElement>('[data-scroll-to]'));

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sectionMap = new Map<string, HTMLElement>();

  sections.forEach((section) => {
    const id = section.dataset.section;
    if (id) sectionMap.set(id, section);
  });

  let activeIndex = 0;
  let activeSectionId = sections[0].dataset.section ?? '';
  let scrollAnimRaf = 0;
  let isAnimating = false;
  let animEndTime = 0;
  let hashTimer = 0;

  const isFullPageMode = (): boolean => {
    if (prefersReducedMotion) return false;
    return window.innerWidth > 960 && window.innerHeight >= 560;
  };

  const syncHashDebounced = (sectionId: string) => {
    if (hashTimer) window.clearTimeout(hashTimer);
    hashTimer = window.setTimeout(() => {
      if (window.location.hash !== `#${sectionId}`) {
        window.history.replaceState(null, '', `#${sectionId}`);
      }
    }, 220);
  };

  const applySectionStates = (activeIdx: number) => {
    sections.forEach((sec, idx) => {
      sec.classList.toggle('is-visible', idx === activeIdx);
      sec.classList.toggle('is-above', idx < activeIdx);
      sec.classList.toggle('is-below', idx > activeIdx);
    });
  };

  // Initialize starting section states (Hero visible, others poised below)
  applySectionStates(0);

  const setActiveByIndex = (index: number, updateHash = true) => {
    const clamped = Math.max(0, Math.min(sections.length - 1, index));
    const section = sections[clamped];
    const sectionId = section?.dataset.section ?? '';
    if (!sectionId) return;

    if (isFullPageMode()) {
      applySectionStates(clamped);
    } else {
      section.classList.add('is-visible');
      section.classList.remove('is-above', 'is-below');
    }

    if (clamped === activeIndex && sectionId === activeSectionId) return;

    activeIndex = clamped;
    activeSectionId = sectionId;

    navLinks.forEach((link) => {
      const isActive = link.dataset.navSection === sectionId;
      link.classList.toggle('is-active', isActive);
      if (isActive) {
        link.setAttribute('aria-current', 'true');
      } else {
        link.removeAttribute('aria-current');
      }
    });

    dotButtons.forEach((btn) => {
      const isActive = btn.dataset.dotSection === sectionId;
      btn.classList.toggle('is-active', isActive);
      if (isActive) {
        btn.setAttribute('aria-current', 'true');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    if (updateHash) {
      syncHashDebounced(sectionId);
    }
  };

  const updateProgressBar = () => {
    if (!progressBar) return;
    const maxScroll = container.scrollHeight - container.clientHeight;
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, container.scrollTop / maxScroll)) : 0;
    progressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
  };

  const detectNearestSectionIndex = (): number => {
    const viewportMid = container.scrollTop + container.clientHeight * 0.45;
    let nearestIndex = 0;
    let minDistance = Number.POSITIVE_INFINITY;

    for (let i = 0; i < sections.length; i++) {
      const sec = sections[i];
      const secTop = sec.offsetTop;
      const secBottom = secTop + sec.offsetHeight;
      if (viewportMid >= secTop && viewportMid < secBottom) {
        return i;
      }
      const dist = Math.abs(secTop - container.scrollTop);
      if (dist < minDistance) {
        minDistance = dist;
        nearestIndex = i;
      }
    }
    return nearestIndex;
  };

  const cancelScrollAnim = () => {
    if (scrollAnimRaf) {
      window.cancelAnimationFrame(scrollAnimRaf);
      scrollAnimRaf = 0;
    }
    if (isAnimating) {
      isAnimating = false;
      container.classList.remove('is-scrolling');
    }
  };

  const scrollToIndex = (targetIndex: number, instant = false) => {
    const clamped = Math.max(0, Math.min(sections.length - 1, targetIndex));
    const target = sections[clamped];
    if (!target) return;

    const prevIndex = activeIndex;
    cancelScrollAnim();
    target.classList.add('is-visible');
    setActiveByIndex(clamped, true);

    const startTop = container.scrollTop;
    const endTop = target.offsetTop;
    const distance = endTop - startTop;

    if (instant || prefersReducedMotion || Math.abs(distance) < 2) {
      container.scrollTop = endTop;
      updateProgressBar();
      return;
    }

    const sectionJump = Math.max(1, Math.abs(clamped - prevIndex));
    const duration = Math.min(680, 440 + sectionJump * 75);
    const startTime = performance.now();
    isAnimating = true;
    container.classList.add('is-scrolling');

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = easeOutQuart(t);

      container.scrollTop = startTop + distance * eased;
      updateProgressBar();

      if (t < 1) {
        scrollAnimRaf = window.requestAnimationFrame(step);
      } else {
        container.scrollTop = endTop;
        updateProgressBar();
        scrollAnimRaf = 0;
        isAnimating = false;
        container.classList.remove('is-scrolling');
        animEndTime = performance.now();
      }
    };

    scrollAnimRaf = window.requestAnimationFrame(step);
  };

  const scrollToSectionId = (sectionId: string, instant = false) => {
    const index = sections.findIndex((s) => s.dataset.section === sectionId);
    if (index !== -1) {
      scrollToIndex(index, instant);
    }
  };

  // Wire nav links
  navLinks.forEach((link) => {
    link.addEventListener('click', (event) => {
      const targetId = link.dataset.navSection;
      if (!targetId) return;
      event.preventDefault();
      scrollToSectionId(targetId);
    });
  });

  // Wire side dots
  dotButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.dotSection;
      if (targetId) scrollToSectionId(targetId);
    });
  });

  // Wire CTA buttons, brand link, mini-player jump link, back-to-top, scroll-cue
  scrollTriggers.forEach((trigger) => {
    trigger.addEventListener('click', (event) => {
      const targetId = trigger.dataset.scrollTo;
      if (!targetId) return;
      event.preventDefault();
      scrollToSectionId(targetId);
    });
  });

  // Silky single-flick wheel glide on desktop (supports both mouse wheel & precision trackpad)
  let lastWheelTime = 0;
  let lastAbsDelta = 0;

  container.addEventListener(
    'wheel',
    (event: WheelEvent) => {
      if (!isFullPageMode()) return;
      if (event.ctrlKey || event.metaKey) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (canInnerElementScroll(event.target, event.deltaY, container)) return;

      const deltaY = event.deltaY;
      const absDelta = Math.abs(deltaY);
      if (absDelta < 4) return;

      const current = detectNearestSectionIndex();
      const currentSection = sections[current];

      // Allow scrolling inside an oversized section before snapping to the next/previous section
      if (currentSection && currentSection.scrollHeight > container.clientHeight + 12) {
        const secTop = currentSection.offsetTop;
        const secBottom = secTop + currentSection.scrollHeight;
        const viewTop = container.scrollTop;
        const viewBottom = viewTop + container.clientHeight;
        if ((deltaY > 0 && viewBottom < secBottom - 6) || (deltaY < 0 && viewTop > secTop + 6)) {
          return;
        }
      }

      event.preventDefault();

      const now = performance.now();
      const sinceLastWheel = now - lastWheelTime;
      const sinceAnimEnd = now - animEndTime;

      if (isAnimating) {
        lastWheelTime = now;
        lastAbsDelta = absDelta;
        return;
      }

      // Filter out decaying trackpad inertia tail right after a section transition finishes
      const isInertiaTail =
        sinceAnimEnd < 380 &&
        sinceLastWheel < 90 &&
        absDelta < 55 &&
        absDelta <= lastAbsDelta + 6;

      lastWheelTime = now;
      lastAbsDelta = absDelta;

      if (isInertiaTail) return;

      const direction = deltaY > 0 ? 1 : -1;
      const nextIndex = Math.max(0, Math.min(sections.length - 1, current + direction));

      if (nextIndex !== current) {
        scrollToIndex(nextIndex);
      }
    },
    { passive: false }
  );

  // Stop programmatic animation if user grabs scrollbar or touches screen
  container.addEventListener('touchstart', cancelScrollAnim, { passive: true });
  container.addEventListener('pointerdown', (event: PointerEvent) => {
    if (event.target === container) {
      cancelScrollAnim();
    }
  });

  // Continuous directional reveal/exit observer for free-scroll / mobile mode
  if (typeof IntersectionObserver !== 'undefined') {
    const revealObserver = new IntersectionObserver(
      (entries) => {
        if (isFullPageMode()) return;
        const rootTop = container.getBoundingClientRect().top;
        entries.forEach((entry) => {
          const section = entry.target as HTMLElement;
          if (entry.isIntersecting) {
            section.classList.add('is-visible');
            section.classList.remove('is-above', 'is-below');
          } else {
            const exitedAbove = entry.boundingClientRect.top < rootTop;
            section.classList.remove('is-visible');
            section.classList.toggle('is-above', exitedAbove);
            section.classList.toggle('is-below', !exitedAbove);
          }
        });
      },
      {
        root: container,
        threshold: 0.14
      }
    );

    sections.forEach((section) => {
      revealObserver.observe(section);
    });
  } else {
    sections.forEach((section) => section.classList.add('is-visible'));
  }

  // Passive rAF scroll sync for progress bar + active section during manual/touch scrolling
  let scrollRaf = 0;
  const onScrollFrame = () => {
    scrollRaf = 0;
    updateProgressBar();
    if (!isAnimating) {
      setActiveByIndex(detectNearestSectionIndex(), true);
    }
  };

  container.addEventListener(
    'scroll',
    () => {
      if (isAnimating) return;
      if (!scrollRaf) {
        scrollRaf = window.requestAnimationFrame(onScrollFrame);
      }
    },
    { passive: true }
  );
  updateProgressBar();

  // Keep current section neatly aligned on window resize in desktop full-page mode
  let resizeTimer = 0;
  window.addEventListener(
    'resize',
    () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (isFullPageMode() && !isAnimating) {
          container.scrollTop = sections[activeIndex]?.offsetTop ?? 0;
          updateProgressBar();
        }
      }, 150);
    },
    { passive: true }
  );

  // Keyboard navigation between sections
  window.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;

    const overlayVisible =
      overlay &&
      overlay.style.display !== 'none' &&
      !overlay.classList.contains('is-hidden');
    if (overlayVisible) return;

    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

    const current = detectNearestSectionIndex();

    if (event.key === 'ArrowDown' || event.key === 'PageDown') {
      if (current < sections.length - 1) {
        event.preventDefault();
        scrollToIndex(current + 1);
      }
    } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
      if (current > 0) {
        event.preventDefault();
        scrollToIndex(current - 1);
      }
    } else if (event.key === 'Home') {
      event.preventDefault();
      scrollToIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      scrollToIndex(sections.length - 1);
    }
  });

  // Honor initial hash if present
  const initialHash = window.location.hash.replace(/^#/, '');
  if (initialHash && sectionMap.has(initialHash)) {
    scrollToSectionId(initialHash, true);
  }
}
