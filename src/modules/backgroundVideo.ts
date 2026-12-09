export function initBackgroundVideo(
  bgVideoEl: HTMLVideoElement | null,
  bannerVideoEl: HTMLVideoElement | null,
  playlist: readonly string[]
): void {
  if (!bgVideoEl || playlist.length === 0) return;

  let currentBgIndex = Math.floor(Math.random() * playlist.length);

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
    }, 800);
  };

  bgVideoEl.addEventListener('ended', () => {
    currentBgIndex = (currentBgIndex + 1) % playlist.length;
    loadNextBackground(currentBgIndex);
  });

  // Tạm dừng video khi ẩn tab để tiết kiệm GPU & pin
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      bgVideoEl.pause();
      bannerVideoEl?.pause();
    } else {
      playSafe(bgVideoEl);
      playSafe(bannerVideoEl);
    }
  });
}
