import { PLAYLIST } from '../data/playlist';

interface MusicPlayerElements {
  audio: HTMLAudioElement | null;
  overlay: HTMLElement | null;
  songTitle: HTMLElement | null;
  currentTime: HTMLElement | null;
  duration: HTMLElement | null;
  playPauseBtn: HTMLElement | null;
  prevBtn: HTMLElement | null;
  nextBtn: HTMLElement | null;
  progressBar: HTMLInputElement | null;
  volumeSlider: HTMLInputElement | null;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const min = Math.floor(seconds / 60);
  const sec = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${min}:${sec}`;
}

export function initMusicPlayer(els: MusicPlayerElements): void {
  const {
    audio,
    overlay,
    songTitle,
    currentTime,
    duration,
    playPauseBtn,
    prevBtn,
    nextBtn,
    progressBar,
    volumeSlider
  } = els;

  if (!audio || PLAYLIST.length === 0) return;

  let currentSongIndex = Math.floor(Math.random() * PLAYLIST.length);
  let isSeeking = false;

  const setPlayIcon = (isPlaying: boolean) => {
    const icon = playPauseBtn?.querySelector('i');
    if (icon) {
      icon.className = isPlaying ? 'fa-solid fa-pause' : 'fa-solid fa-play';
    }
    playPauseBtn?.setAttribute('aria-label', isPlaying ? 'Tạm dừng nhạc' : 'Phát nhạc');
  };

  const loadSong = (index: number, autoPlay = true) => {
    const song = PLAYLIST[index];
    audio.src = encodeURI(song.file);
    if (songTitle) songTitle.textContent = song.title;
    if (progressBar) progressBar.value = '0';
    if (currentTime) currentTime.textContent = '0:00';
    if (duration) duration.textContent = '0:00';

    if (autoPlay) {
      audio
        .play()
        .then(() => setPlayIcon(true))
        .catch(() => setPlayIcon(false));
    }
  };

  const nextSong = () => {
    currentSongIndex = (currentSongIndex + 1) % PLAYLIST.length;
    loadSong(currentSongIndex, true);
  };

  const prevSong = () => {
    currentSongIndex = (currentSongIndex - 1 + PLAYLIST.length) % PLAYLIST.length;
    loadSong(currentSongIndex, true);
  };

  const togglePlayPause = () => {
    if (!audio.src) {
      loadSong(currentSongIndex, true);
      return;
    }

    if (audio.paused) {
      audio
        .play()
        .then(() => setPlayIcon(true))
        .catch(() => setPlayIcon(false));
    } else {
      audio.pause();
      setPlayIcon(false);
    }
  };

  // Overlay click to satisfy browser autoplay policy and start lazy audio load
  overlay?.addEventListener('click', () => {
    audio.volume = volumeSlider ? Number(volumeSlider.value) : 0.3;
    loadSong(currentSongIndex, true);
    overlay.classList.add('is-hidden');
    window.setTimeout(() => {
      overlay.style.display = 'none';
    }, 350);
  });

  prevBtn?.addEventListener('click', prevSong);
  nextBtn?.addEventListener('click', nextSong);
  playPauseBtn?.addEventListener('click', togglePlayPause);

  volumeSlider?.addEventListener('input', () => {
    audio.volume = Number(volumeSlider.value);
  });

  progressBar?.addEventListener('pointerdown', () => {
    isSeeking = true;
  });

  progressBar?.addEventListener('pointerup', () => {
    isSeeking = false;
  });

  progressBar?.addEventListener('input', () => {
    if (audio.duration && Number.isFinite(audio.duration)) {
      audio.currentTime = (Number(progressBar.value) / 100) * audio.duration;
    }
  });

  audio.addEventListener('loadedmetadata', () => {
    if (duration) duration.textContent = formatTime(audio.duration);
  });

  audio.addEventListener('timeupdate', () => {
    if (!audio.duration || !Number.isFinite(audio.duration)) return;
    if (progressBar && !isSeeking) {
      progressBar.value = ((audio.currentTime / audio.duration) * 100).toString();
    }
    if (currentTime) currentTime.textContent = formatTime(audio.currentTime);
    if (duration) duration.textContent = formatTime(audio.duration);
  });

  audio.addEventListener('ended', nextSong);
  audio.addEventListener('error', () => {
    console.warn('Lỗi tải bài hát, tự động chuyển bài tiếp theo...');
    nextSong();
  });

  // Hiển thị sẵn tên bài đầu tiên trước khi người dùng nhấn Click
  if (songTitle) {
    songTitle.textContent = PLAYLIST[currentSongIndex].title;
  }
}
