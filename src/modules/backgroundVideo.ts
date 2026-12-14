export function initBackgroundVideo(
  bgVideoEl: HTMLVideoElement | null,
  bannerVideoEl: HTMLVideoElement | null,
  playlist: readonly string[]
): void {
  if (!bgVideoEl || playlist.length === 0) return;

  let currentBgIndex = Math.floor(Math.random() * playlist.length);
  let failedAttempts = 0;
  let bannerInView = true;

  bgVideoEl.muted = true;
  bgVideoEl.playsInline = true;

  const playSafe = (video: HTMLVideoElement | null) => {
    if (!video) return;
    video.play().catch(() => {
      // Autoplay có thể bị trình duyệt chặn tạm thời trước tương tác đầu tiên
    });
  };

  bgVideoEl.src = playlist[currentBgIndex];
  playSafe(bgVideoEl);

  const loadNextBackground = (index: number) => {
    bgVideoEl.classList.add('blur-transition');
    window.setTimeout(() => {
      bgVideoEl.src = playlist[index];
      playSafe(bgVideoEl);
      bgVideoEl.classList.remove('blur-transition');
    }, 650);
  };

  bgVideoEl.addEventListener('playing', () => {
    failedAttempts = 0;
  });

  bgVideoEl.addEventListener('ended', () => {
    currentBgIndex = (currentBgIndex + 1) % playlist.length;
    loadNextBackground(currentBgIndex);
  });

  bgVideoEl.addEventListener('error', () => {
    failedAttempts += 1;
    if (failedAttempts < playlist.length) {
      currentBgIndex = (currentBgIndex + 1) % playlist.length;
      bgVideoEl.src = playlist[currentBgIndex];
      playSafe(bgVideoEl);
    }
  });

  // Tự tạm dừng banner.mp4 (video 32MB) khi đã cuộn khỏi phần Profile để tránh giải mã 2 video cùng lúc
  if (bannerVideoEl && typeof IntersectionObserver !== 'undefined') {
    const bannerObserver = new IntersectionObserver(
      (entries) => {
        bannerInView = entries[0]?.isIntersecting ?? true;
        if (bannerInView && !document.hidden) {
          playSafe(bannerVideoEl);
        } else {
          bannerVideoEl.pause();
        }
      },
      { threshold: 0.05 }
    );
    bannerObserver.observe(bannerVideoEl);
  }

  // Đảm bảo video chạy sau tương tác đầu tiên nếu trình duyệt chặn autoplay ban đầu
  const resumeOnInteraction = () => {
    if (bgVideoEl.paused) playSafe(bgVideoEl);
    if (bannerVideoEl && bannerInView && bannerVideoEl.paused) playSafe(bannerVideoEl);
  };
  window.addEventListener('pointerdown', resumeOnInteraction, { once: true, passive: true });

  // Tạm dừng video khi ẩn tab để tiết kiệm GPU & pin
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      bgVideoEl.pause();
      bannerVideoEl?.pause();
    } else {
      playSafe(bgVideoEl);
      if (bannerInView) playSafe(bannerVideoEl);
    }
  });
}
