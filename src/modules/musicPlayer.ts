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
  trackCounter?: HTMLElement | null;
  playlistTotal?: HTMLElement | null;
  playlistList?: HTMLElement | null;
  miniPlayBtn?: HTMLElement | null;
  miniSongTitle?: HTMLElement | null;
  miniEq?: HTMLElement | null;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const min = Math.floor(seconds / 60);
  const sec = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${min}:${sec}`;
}

function padTwo(num: number): string {
  return num.toString().padStart(2, '0');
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
    volumeSlider,
    trackCounter,
    playlistTotal,
    playlistList,
    miniPlayBtn,
    miniSongTitle,
    miniEq
  } = els;

  if (!audio || PLAYLIST.length === 0) return;

  let currentSongIndex = Math.floor(Math.random() * PLAYLIST.length);
  let isSeeking = false;
  const playlistButtons: HTMLButtonElement[] = [];

  const updateTrackMeta = (index: number) => {
    const song = PLAYLIST[index];
    if (songTitle) songTitle.textContent = song.title;
    if (miniSongTitle) miniSongTitle.textContent = song.title;
    if (trackCounter) {
      trackCounter.textContent = `${padTwo(index + 1)} / ${padTwo(PLAYLIST.length)}`;
    }

    playlistButtons.forEach((btn, btnIndex) => {
      const isCurrent = btnIndex === index;
      btn.classList.toggle('is-active', isCurrent);
      btn.setAttribute('aria-current', isCurrent ? 'true' : 'false');
    });
  };

  const setPlayState = (isPlaying: boolean) => {
    const iconClass = isPlaying ? 'fa-solid fa-pause' : 'fa-solid fa-play';
    const label = isPlaying ? 'Tạm dừng nhạc' : 'Phát nhạc';

    const mainIcon = playPauseBtn?.querySelector('i');
    if (mainIcon) mainIcon.className = iconClass;
    playPauseBtn?.setAttribute('aria-label', label);

    const miniIcon = miniPlayBtn?.querySelector('i');
    if (miniIcon) miniIcon.className = iconClass;
    miniPlayBtn?.setAttribute('aria-label', label);

    miniEq?.classList.toggle('is-playing', isPlaying);

    playlistButtons.forEach((btn, idx) => {
      const stateIcon = btn.querySelector<HTMLElement>('.playlist-item-state i');
      if (!stateIcon) return;
      if (idx === currentSongIndex && isPlaying) {
        stateIcon.className = 'fa-solid fa-volume-high';
      } else {
        stateIcon.className = 'fa-solid fa-music';
      }
    });
  };

  const loadSong = (index: number, autoPlay = true) => {
    currentSongIndex = index;
    const song = PLAYLIST[index];
    audio.src = encodeURI(song.file);
    updateTrackMeta(index);

    if (progressBar) progressBar.value = '0';
    if (currentTime) currentTime.textContent = '0:00';
    if (duration) duration.textContent = '0:00';

    if (autoPlay) {
      audio.volume = volumeSlider ? Number(volumeSlider.value) : 0.3;
      audio
        .play()
        .then(() => setPlayState(true))
        .catch(() => setPlayState(false));
    }
  };

  const nextSong = () => {
    loadSong((currentSongIndex + 1) % PLAYLIST.length, true);
  };

  const prevSong = () => {
    loadSong((currentSongIndex - 1 + PLAYLIST.length) % PLAYLIST.length, true);
  };

  const togglePlayPause = () => {
    if (!audio.src) {
      loadSong(currentSongIndex, true);
      return;
    }

    if (audio.paused) {
      audio
        .play()
        .then(() => setPlayState(true))
        .catch(() => setPlayState(false));
    } else {
      audio.pause();
      setPlayState(false);
    }
  };

  // Render interactive playlist items
  if (playlistTotal) {
    playlistTotal.textContent = `${PLAYLIST.length} TRACKS`;
  }

  if (playlistList) {
    const fragment = document.createDocumentFragment();

    PLAYLIST.forEach((song, index) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'playlist-item-btn';

      const idxSpan = document.createElement('span');
      idxSpan.className = 'playlist-item-index';
      idxSpan.textContent = padTwo(index + 1);

      const titleSpan = document.createElement('span');
      titleSpan.className = 'playlist-item-title';
      titleSpan.textContent = song.title;

      const stateSpan = document.createElement('span');
      stateSpan.className = 'playlist-item-state';
      stateSpan.setAttribute('aria-hidden', 'true');
      const stateIcon = document.createElement('i');
      stateIcon.className = 'fa-solid fa-music';
      stateSpan.appendChild(stateIcon);

      btn.appendChild(idxSpan);
      btn.appendChild(titleSpan);
      btn.appendChild(stateSpan);

      btn.addEventListener('click', () => {
        if (index === currentSongIndex && audio.src) {
          togglePlayPause();
        } else {
          loadSong(index, true);
        }
      });

      playlistButtons.push(btn);
      li.appendChild(btn);
      fragment.appendChild(li);
    });

    playlistList.textContent = '';
    playlistList.appendChild(fragment);
  }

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
  miniPlayBtn?.addEventListener('click', togglePlayPause);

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

  audio.addEventListener('play', () => setPlayState(true));
  audio.addEventListener('pause', () => setPlayState(false));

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

  // Hiển thị sẵn bài hát ban đầu trước khi người dùng nhấn Click
  updateTrackMeta(currentSongIndex);
  setPlayState(false);
}
