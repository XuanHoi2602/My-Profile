import {
  fetchYouTubeTrackMeta,
  getYouTubeThumbnail,
  loadPlaylistConfig,
  subscribePlaylistUpdates,
  type PlaylistConfig,
  type PlaylistTrack
} from '../data/playlist';
import { YT_STATE, YouTubeAudioEngine } from './youtubeEngine';

export interface MusicPlaybackSnapshot {
  playing: boolean;
  source: 'audio' | 'youtube';
  volume: number;
}

export interface MusicPlayerElements {
  audio: HTMLAudioElement | null;
  ytHost: HTMLElement | null;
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
  playlistHeading?: HTMLElement | null;
  playlistTotal?: HTMLElement | null;
  playlistList?: HTMLElement | null;
  miniPlayBtn?: HTMLElement | null;
  miniSongTitle?: HTMLElement | null;
  miniEq?: HTMLElement | null;
  onPlaybackChange?: (snapshot: MusicPlaybackSnapshot) => void;
  onTrackChange?: (track: { title: string; author?: string; videoId?: string; duration?: number }) => void;
  onTimeUpdate?: (timeSec: number, durationSec: number) => void;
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

export interface MusicPlayerController {
  seekTo: (seconds: number) => void;
}

export function initMusicPlayer(els: MusicPlayerElements): MusicPlayerController {
  const {
    audio,
    ytHost,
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
    playlistHeading,
    playlistTotal,
    playlistList,
    miniPlayBtn,
    miniSongTitle,
    miniEq,
    onPlaybackChange,
    onTrackChange,
    onTimeUpdate
  } = els;

  if (!audio || !ytHost) {
    return { seekTo: () => {} };
  }

  const ytEngine = new YouTubeAudioEngine(ytHost);
  const metaCache = new Map<string, { title: string; author?: string }>();
  const pendingMetaFetches = new Set<string>();

  let config: PlaylistConfig | null = null;
  let tracks: PlaylistTrack[] = [];
  let currentIndex = 0;
  let activeSource: 'audio' | 'youtube' = 'youtube';
  let isPlaying = false;
  let isSeeking = false;
  let hasUserStarted = false;
  let pendingAutoPlay = false;
  let ytPlaylistLoadedId = '';
  let consecutiveErrors = 0;
  let ytProgressTimer = 0;
  let skipTimer = 0;
  let playlistButtons: HTMLButtonElement[] = [];

  const getVolume = (): number => {
    const raw = volumeSlider ? Number(volumeSlider.value) : 0.3;
    return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.3;
  };

  const emitPlaybackChange = () => {
    onPlaybackChange?.({
      playing: isPlaying,
      source: activeSource,
      volume: getVolume()
    });
  };

  const stopYtProgressPolling = () => {
    if (ytProgressTimer) {
      window.clearInterval(ytProgressTimer);
      ytProgressTimer = 0;
    }
  };

  const startYtProgressPolling = () => {
    stopYtProgressPolling();
    ytProgressTimer = window.setInterval(() => {
      if (activeSource !== 'youtube') return;
      const dur = ytEngine.getDuration();
      const cur = ytEngine.getCurrentTime();
      if (dur > 0) {
        if (progressBar && !isSeeking) {
          progressBar.value = Math.min(100, (cur / dur) * 100).toString();
        }
        if (currentTime) currentTime.textContent = formatTime(cur);
        if (duration) duration.textContent = formatTime(dur);
        onTimeUpdate?.(cur, dur);
      }
    }, 150);
  };

  const resetProgressUI = () => {
    if (progressBar) progressBar.value = '0';
    if (currentTime) currentTime.textContent = '0:00';
    if (duration) duration.textContent = '0:00';
  };

  const setPlayState = (playing: boolean) => {
    isPlaying = playing;
    const iconClass = playing ? 'fa-solid fa-pause' : 'fa-solid fa-play';
    const label = playing ? 'Tạm dừng nhạc' : 'Phát nhạc';

    const mainIcon = playPauseBtn?.querySelector('i');
    if (mainIcon) mainIcon.className = iconClass;
    playPauseBtn?.setAttribute('aria-label', label);

    const miniIcon = miniPlayBtn?.querySelector('i');
    if (miniIcon) miniIcon.className = iconClass;
    miniPlayBtn?.setAttribute('aria-label', label);

    miniEq?.classList.toggle('is-playing', playing);

    playlistButtons.forEach((btn, idx) => {
      const stateIcon = btn.querySelector<HTMLElement>('.playlist-item-state i');
      if (!stateIcon) return;
      if (idx === currentIndex && playing) {
        stateIcon.className = 'fa-solid fa-volume-high';
      } else {
        stateIcon.className = 'fa-solid fa-music';
      }
    });

    if (playing && activeSource === 'youtube') {
      startYtProgressPolling();
    } else if (!playing) {
      stopYtProgressPolling();
    }

    emitPlaybackChange();
  };

  const updateTrackMetaUI = (index: number, fallbackTitle?: string) => {
    const track = tracks[index];
    const title = track?.title || fallbackTitle || 'Chưa có bài hát';

    if (songTitle) songTitle.textContent = title;
    if (miniSongTitle) miniSongTitle.textContent = title;

    if (trackCounter) {
      if (tracks.length > 0) {
        trackCounter.textContent = `${padTwo(index + 1)} / ${padTwo(tracks.length)}`;
      } else if (config?.mode === 'youtube-playlist' && config.youtubePlaylistId) {
        trackCounter.textContent = 'PLAYLIST';
      } else {
        trackCounter.textContent = '00 / 00';
      }
    }

    playlistButtons.forEach((btn, btnIdx) => {
      const isCurrent = btnIdx === index;
      btn.classList.toggle('is-active', isCurrent);
      btn.setAttribute('aria-current', isCurrent ? 'true' : 'false');
    });

    if (track) {
      const liveDur = activeSource === 'youtube' ? ytEngine.getDuration() : Number.isFinite(audio.duration) ? audio.duration : 0;
      onTrackChange?.({
        title: track.title,
        author: track.author,
        videoId: track.videoId,
        duration: liveDur > 0 ? liveDur : undefined
      });
    } else if (fallbackTitle) {
      onTrackChange?.({
        title: fallbackTitle,
        videoId: ytEngine.getVideoData()?.video_id,
        duration: ytEngine.getDuration() || undefined
      });
    }
  };

  const updatePlaylistHeadingUI = () => {
    if (playlistHeading && config) {
      const label = config.playlistName.trim() || 'PLAYLIST';
      playlistHeading.textContent = label.toUpperCase();
    }

    if (playlistTotal) {
      if (tracks.length > 0) {
        playlistTotal.textContent = `${tracks.length} TRACKS`;
      } else if (config?.mode === 'youtube-playlist' && config.youtubePlaylistId) {
        playlistTotal.textContent = 'SYNCING...';
      } else {
        playlistTotal.textContent = '0 TRACKS';
      }
    }
  };

  const renderPlaylistUI = () => {
    updatePlaylistHeadingUI();
    playlistButtons = [];
    if (!playlistList) return;

    playlistList.textContent = '';

    if (tracks.length === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'playlist-empty-item';
      const msg = document.createElement('p');
      msg.textContent =
        config?.mode === 'youtube-playlist' && config.youtubePlaylistId
          ? 'Đang kết nối Playlist YouTube... Nhấn nút Phát để đồng bộ danh sách bài.'
          : 'Chưa có bài nhạc nào. Mở trang Admin để gắn link YouTube Playlist hoặc thêm bài hát.';

      const adminLink = document.createElement('a');
      adminLink.href = './admin.html';
      adminLink.className = 'playlist-admin-cta';
      adminLink.innerHTML = '<i class="fa-solid fa-sliders"></i><span>Mở trang Admin Playlist</span>';

      emptyLi.appendChild(msg);
      emptyLi.appendChild(adminLink);
      playlistList.appendChild(emptyLi);
      return;
    }

    const fragment = document.createDocumentFragment();
    tracks.forEach((track, index) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'playlist-item-btn';

      const idxSpan = document.createElement('span');
      idxSpan.className = 'playlist-item-index';
      idxSpan.textContent = padTwo(index + 1);

      const titleSpan = document.createElement('span');
      titleSpan.className = 'playlist-item-title';
      titleSpan.textContent = track.title;
      titleSpan.title = track.title;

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
        hasUserStarted = true;
        if (index === currentIndex && isPlaying) {
          togglePlayPause();
        } else if (index === currentIndex && !isPlaying && hasTrackLoaded()) {
          togglePlayPause();
        } else {
          loadTrack(index, true);
        }
      });

      playlistButtons.push(btn);
      li.appendChild(btn);
      fragment.appendChild(li);
    });

    playlistList.appendChild(fragment);
    updateTrackMetaUI(currentIndex);
    setPlayState(isPlaying);
  };

  const hasTrackLoaded = (): boolean => {
    if (activeSource === 'audio') {
      return Boolean(audio.src);
    }
    const st = ytEngine.getPlayerState();
    return st !== YT_STATE.UNSTARTED;
  };

  const resolveMissingTitles = (targetTracks: PlaylistTrack[]) => {
    const needFetch = targetTracks.filter(
      (t) =>
        t.type === 'youtube' &&
        t.videoId &&
        /^YouTube Track #\d+$/i.test(t.title) &&
        !metaCache.has(t.videoId) &&
        !pendingMetaFetches.has(t.videoId)
    );

    if (needFetch.length === 0) return;

    const batchSize = 4;
    let cursor = 0;

    const processNextBatch = async () => {
      const slice = needFetch.slice(cursor, cursor + batchSize);
      cursor += batchSize;
      if (slice.length === 0) return;

      await Promise.all(
        slice.map(async (track) => {
          const videoId = track.videoId;
          if (!videoId) return;
          pendingMetaFetches.add(videoId);
          const meta = await fetchYouTubeTrackMeta(videoId);
          pendingMetaFetches.delete(videoId);
          if (!meta?.title) return;

          metaCache.set(videoId, { title: meta.title, author: meta.author });

          const idx = tracks.findIndex((item) => item.videoId === videoId);
          if (idx !== -1) {
            tracks[idx].title = meta.title;
            if (meta.author) tracks[idx].author = meta.author;
            const titleEl = playlistButtons[idx]?.querySelector<HTMLElement>('.playlist-item-title');
            if (titleEl) {
              titleEl.textContent = meta.title;
              titleEl.title = meta.title;
            }
            if (idx === currentIndex) {
              updateTrackMetaUI(currentIndex);
            }
          }
        })
      );

      if (cursor < needFetch.length) {
        window.setTimeout(() => void processNextBatch(), 120);
      }
    };

    void processNextBatch();
  };

  const syncTracksFromLiveYtPlaylist = () => {
    if (!config || config.mode !== 'youtube-playlist') return;
    const liveIds = ytEngine.getPlaylist();
    if (liveIds.length === 0) return;

    const existingByVideoId = new Map<string, PlaylistTrack>();
    tracks.forEach((t) => {
      if (t.videoId) existingByVideoId.set(t.videoId, t);
    });

    const sameOrder =
      liveIds.length === tracks.length && liveIds.every((id, idx) => tracks[idx]?.videoId === id);

    if (!sameOrder) {
      tracks = liveIds.map((videoId, idx) => {
        const cached = metaCache.get(videoId);
        const existing = existingByVideoId.get(videoId);
        return {
          id: `yt-${videoId}-${idx}`,
          type: 'youtube',
          videoId,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          title: cached?.title || existing?.title || `YouTube Track #${idx + 1}`,
          author: cached?.author || existing?.author,
          thumbnail: existing?.thumbnail || getYouTubeThumbnail(videoId)
        };
      });

      const ytIdx = ytEngine.getPlaylistIndex();
      if (ytIdx >= 0 && ytIdx < tracks.length) {
        currentIndex = ytIdx;
      } else if (currentIndex >= tracks.length) {
        currentIndex = 0;
      }

      renderPlaylistUI();
      resolveMissingTitles(tracks);
    }
  };

  const syncCurrentVideoTitleFromYt = () => {
    const data = ytEngine.getVideoData();
    if (!data?.video_id || !data.title) return;

    metaCache.set(data.video_id, { title: data.title, author: data.author });

    if (config?.mode === 'youtube-playlist') {
      const ytIdx = ytEngine.getPlaylistIndex();
      if (ytIdx >= 0 && ytIdx < tracks.length) {
        currentIndex = ytIdx;
      }
    }

    const activeTrack = tracks[currentIndex];
    if (activeTrack && activeTrack.videoId === data.video_id) {
      activeTrack.title = data.title;
      if (data.author) activeTrack.author = data.author;
      const titleEl = playlistButtons[currentIndex]?.querySelector<HTMLElement>('.playlist-item-title');
      if (titleEl) {
        titleEl.textContent = data.title;
        titleEl.title = data.title;
      }
    }

    updateTrackMetaUI(currentIndex, data.title);
  };

  const pickNextIndex = (direction: 1 | -1): number => {
    if (tracks.length <= 1) return 0;
    if (config?.shuffle && direction === 1) {
      let nextIdx = currentIndex;
      for (let attempt = 0; attempt < 6 && nextIdx === currentIndex; attempt++) {
        nextIdx = Math.floor(Math.random() * tracks.length);
      }
      return nextIdx;
    }
    return (currentIndex + direction + tracks.length) % tracks.length;
  };

  const loadTrack = (index: number, autoPlay: boolean) => {
    if (skipTimer) {
      window.clearTimeout(skipTimer);
      skipTimer = 0;
    }

    // Native YouTube playlist mode when list hasn't synced yet
    if (config?.mode === 'youtube-playlist' && config.youtubePlaylistId && tracks.length === 0) {
      activeSource = 'youtube';
      audio.pause();
      resetProgressUI();
      ytEngine.setVolume(getVolume());
      if (autoPlay) {
        pendingAutoPlay = !ytEngine.isReady();
        ytPlaylistLoadedId = config.youtubePlaylistId;
        ytEngine.loadPlaylist(config.youtubePlaylistId, 0);
      } else {
        ytPlaylistLoadedId = config.youtubePlaylistId;
        ytEngine.cuePlaylist(config.youtubePlaylistId, 0);
      }
      updateTrackMetaUI(0, config.playlistName || 'YouTube Playlist');
      return;
    }

    if (tracks.length === 0) {
      setPlayState(false);
      updateTrackMetaUI(0, 'Chưa có bài hát (mở /admin)');
      return;
    }

    currentIndex = Math.max(0, Math.min(index, tracks.length - 1));
    const track = tracks[currentIndex];
    resetProgressUI();
    updateTrackMetaUI(currentIndex);

    if (track.type === 'youtube' && track.videoId) {
      activeSource = 'youtube';
      audio.pause();
      ytEngine.setVolume(getVolume());

      if (
        config?.mode === 'youtube-playlist' &&
        config.youtubePlaylistId &&
        ytPlaylistLoadedId === config.youtubePlaylistId &&
        ytEngine.getPlaylist().length === tracks.length
      ) {
        if (autoPlay) {
          ytEngine.playPlaylistIndex(currentIndex);
        } else {
          ytEngine.cuePlaylist(config.youtubePlaylistId, currentIndex);
        }
      } else if (config?.mode === 'youtube-playlist' && config.youtubePlaylistId) {
        ytPlaylistLoadedId = config.youtubePlaylistId;
        if (autoPlay) {
          pendingAutoPlay = !ytEngine.isReady();
          ytEngine.loadPlaylist(config.youtubePlaylistId, currentIndex);
        } else {
          ytEngine.cuePlaylist(config.youtubePlaylistId, currentIndex);
        }
      } else if (autoPlay) {
        pendingAutoPlay = !ytEngine.isReady();
        ytEngine.playVideo(track.videoId);
      } else {
        ytEngine.cueVideo(track.videoId);
      }
      return;
    }

    // External direct audio URL
    activeSource = 'audio';
    stopYtProgressPolling();
    ytEngine.pause();
    audio.volume = getVolume();
    audio.src = track.url;

    if (autoPlay) {
      audio
        .play()
        .then(() => {
          consecutiveErrors = 0;
          setPlayState(true);
        })
        .catch(() => setPlayState(false));
    }
  };

  const nextTrack = () => {
    if (config?.mode === 'youtube-playlist' && tracks.length === 0 && config.youtubePlaylistId) {
      ytEngine.next();
      return;
    }
    loadTrack(pickNextIndex(1), true);
  };

  const prevTrack = () => {
    if (config?.mode === 'youtube-playlist' && tracks.length === 0 && config.youtubePlaylistId) {
      ytEngine.prev();
      return;
    }
    loadTrack(pickNextIndex(-1), true);
  };

  const togglePlayPause = () => {
    hasUserStarted = true;

    if (tracks.length === 0 && !(config?.mode === 'youtube-playlist' && config.youtubePlaylistId)) {
      return;
    }

    if (activeSource === 'youtube') {
      const state = ytEngine.getPlayerState();
      if (state === YT_STATE.PLAYING || state === YT_STATE.BUFFERING) {
        pendingAutoPlay = false;
        ytEngine.pause();
        setPlayState(false);
      } else if (state === YT_STATE.PAUSED || state === YT_STATE.CUED) {
        ytEngine.setVolume(getVolume());
        ytEngine.play();
      } else {
        loadTrack(currentIndex, true);
      }
      return;
    }

    if (!audio.src) {
      loadTrack(currentIndex, true);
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

  const handlePlaybackError = (reason: string) => {
    console.warn(`Lỗi phát nhạc (${reason}), kiểm tra bài tiếp theo...`);
    consecutiveErrors += 1;

    const maxAttempts = Math.max(1, tracks.length);
    if (consecutiveErrors < maxAttempts && tracks.length > 1) {
      skipTimer = window.setTimeout(() => {
        nextTrack();
      }, 350);
    } else {
      setPlayState(false);
      const errMsg =
        config?.mode === 'youtube-playlist'
          ? 'Không phát được YouTube Playlist (cần Công khai / cho phép nhúng)'
          : 'Không thể phát bài hát này (video chặn nhúng hoặc link lỗi)';
      if (songTitle) songTitle.textContent = errMsg;
      if (miniSongTitle) miniSongTitle.textContent = 'Lỗi phát nhạc';
    }
  };

  const applyConfig = (nextConfig: PlaylistConfig, preservePlay = false) => {
    const shouldAutoPlay = preservePlay && isPlaying;
    config = nextConfig;
    consecutiveErrors = 0;
    ytPlaylistLoadedId = '';

    audio.pause();
    audio.removeAttribute('src');
    ytEngine.stop();
    stopYtProgressPolling();
    setPlayState(false);

    tracks = nextConfig.tracks.map((t) => {
      if (t.videoId && t.title) {
        metaCache.set(t.videoId, { title: t.title, author: t.author });
      }
      return { ...t };
    });

    currentIndex =
      tracks.length > 0 && nextConfig.shuffle ? Math.floor(Math.random() * tracks.length) : 0;

    renderPlaylistUI();

    if (nextConfig.mode === 'youtube-playlist' && nextConfig.youtubePlaylistId) {
      activeSource = 'youtube';
      loadTrack(currentIndex, shouldAutoPlay);
    } else if (tracks.length > 0) {
      loadTrack(currentIndex, shouldAutoPlay);
    } else {
      updateTrackMetaUI(0, 'Chưa có bài hát — mở /admin để thêm');
    }
  };

  // Initialize YouTube Engine eagerly so it's ready by the time user clicks overlay
  ytEngine.init({
    onReady: () => {
      ytEngine.setVolume(getVolume());
      if (pendingAutoPlay && hasUserStarted) {
        pendingAutoPlay = false;
        ytEngine.play();
      }
    },
    onStateChange: (state) => {
      if (activeSource !== 'youtube') return;

      if (state === YT_STATE.PLAYING) {
        consecutiveErrors = 0;
        syncTracksFromLiveYtPlaylist();
        syncCurrentVideoTitleFromYt();
        setPlayState(true);
      } else if (state === YT_STATE.PAUSED) {
        setPlayState(false);
      } else if (state === YT_STATE.CUED) {
        syncTracksFromLiveYtPlaylist();
        syncCurrentVideoTitleFromYt();
        setPlayState(false);
      } else if (state === YT_STATE.BUFFERING) {
        syncTracksFromLiveYtPlaylist();
        syncCurrentVideoTitleFromYt();
      } else if (state === YT_STATE.ENDED) {
        setPlayState(false);
        if (config?.mode === 'youtube-playlist' && !config.shuffle && tracks.length === 0) {
          // YouTube native playlist advances automatically when list wasn't enumerated
          return;
        }
        nextTrack();
      }
    },
    onError: (code) => {
      if (activeSource !== 'youtube') return;
      handlePlaybackError(`YouTube code ${code}`);
    }
  });

  // Overlay click to satisfy browser autoplay policy
  overlay?.addEventListener('click', () => {
    hasUserStarted = true;
    const vol = getVolume();
    audio.volume = vol;
    ytEngine.setVolume(vol);

    if (tracks.length > 0 || (config?.mode === 'youtube-playlist' && config.youtubePlaylistId)) {
      loadTrack(currentIndex, true);
    }

    overlay.classList.add('is-hidden');
    window.setTimeout(() => {
      overlay.style.display = 'none';
    }, 350);
  });

  prevBtn?.addEventListener('click', () => {
    hasUserStarted = true;
    prevTrack();
  });

  nextBtn?.addEventListener('click', () => {
    hasUserStarted = true;
    nextTrack();
  });

  playPauseBtn?.addEventListener('click', togglePlayPause);
  miniPlayBtn?.addEventListener('click', togglePlayPause);

  volumeSlider?.addEventListener('input', () => {
    const vol = getVolume();
    audio.volume = vol;
    ytEngine.setVolume(vol);
    emitPlaybackChange();
  });

  progressBar?.addEventListener('pointerdown', () => {
    isSeeking = true;
  });

  progressBar?.addEventListener('pointerup', () => {
    isSeeking = false;
  });

  progressBar?.addEventListener('change', () => {
    isSeeking = false;
  });

  progressBar?.addEventListener('input', () => {
    const pct = Number(progressBar.value) / 100;
    if (activeSource === 'youtube') {
      const dur = ytEngine.getDuration();
      if (dur > 0) {
        const targetSec = pct * dur;
        ytEngine.seekTo(targetSec);
        if (currentTime) currentTime.textContent = formatTime(targetSec);
        onTimeUpdate?.(targetSec, dur);
      }
    } else if (audio.duration && Number.isFinite(audio.duration)) {
      audio.currentTime = pct * audio.duration;
      onTimeUpdate?.(audio.currentTime, audio.duration);
    }
  });

  // HTML5 Audio events (for external direct audio URLs)
  audio.addEventListener('play', () => {
    if (activeSource !== 'audio') return;
    consecutiveErrors = 0;
    setPlayState(true);
  });

  audio.addEventListener('pause', () => {
    if (activeSource !== 'audio') return;
    setPlayState(false);
  });

  audio.addEventListener('loadedmetadata', () => {
    if (activeSource !== 'audio') return;
    if (duration) duration.textContent = formatTime(audio.duration);
  });

  audio.addEventListener('timeupdate', () => {
    if (activeSource !== 'audio') return;
    if (!audio.duration || !Number.isFinite(audio.duration)) return;
    if (progressBar && !isSeeking) {
      progressBar.value = ((audio.currentTime / audio.duration) * 100).toString();
    }
    if (currentTime) currentTime.textContent = formatTime(audio.currentTime);
    if (duration) duration.textContent = formatTime(audio.duration);
    onTimeUpdate?.(audio.currentTime, audio.duration);
  });

  audio.addEventListener('ended', () => {
    if (activeSource !== 'audio') return;
    nextTrack();
  });

  audio.addEventListener('error', () => {
    if (activeSource !== 'audio' || !audio.src) return;
    handlePlaybackError('Audio URL');
  });

  // Live sync whenever Admin updates the playlist
  subscribePlaylistUpdates((updatedConfig) => {
    applyConfig(updatedConfig, true);
  });

  // Load initial playlist config
  void loadPlaylistConfig().then((loadedConfig) => {
    applyConfig(loadedConfig, false);
  });

  const seekTo = (seconds: number) => {
    const safeSec = Math.max(0, seconds);
    if (activeSource === 'youtube') {
      const dur = ytEngine.getDuration();
      ytEngine.seekTo(safeSec);
      if (currentTime) currentTime.textContent = formatTime(safeSec);
      if (progressBar && dur > 0) {
        progressBar.value = Math.min(100, (safeSec / dur) * 100).toString();
      }
      onTimeUpdate?.(safeSec, dur);
    } else if (audio.duration && Number.isFinite(audio.duration)) {
      const clamped = Math.min(audio.duration, safeSec);
      audio.currentTime = clamped;
      if (currentTime) currentTime.textContent = formatTime(clamped);
      if (progressBar) {
        progressBar.value = Math.min(100, (clamped / audio.duration) * 100).toString();
      }
      onTimeUpdate?.(clamped, audio.duration);
    }
  };

  return { seekTo };
}
