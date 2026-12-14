import './styles/admin.css';

import {
  checkAdminServerAvailable,
  createTrackId,
  DEFAULT_PLAYLIST_CONFIG,
  deriveTitleFromUrl,
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  fetchYouTubePlaylistPreview,
  fetchYouTubeTrackMeta,
  getYouTubeThumbnail,
  isValidHttpUrl,
  loadPlaylistConfig,
  normalizePlaylistConfig,
  PLAYLIST_STORAGE_KEY,
  savePlaylistConfig,
  type PlaylistConfig,
  type PlaylistMode,
  type PlaylistTrack
} from './data/playlist';

interface AdminState {
  mode: PlaylistMode;
  playlistName: string;
  youtubePlaylistUrl: string;
  youtubePlaylistId: string;
  shuffle: boolean;
  customTracks: PlaylistTrack[];
  ytPreviewTracks: PlaylistTrack[];
  dirty: boolean;
  lastSavedAt: number | null;
}

function padTwo(num: number): string {
  return num.toString().padStart(2, '0');
}

function formatSavedTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch {
    return '';
  }
}

function showToast(message: string, kind: 'success' | 'error' | 'info' = 'info'): void {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${kind}`;

  const icon = document.createElement('i');
  icon.className =
    kind === 'success'
      ? 'fa-solid fa-circle-check'
      : kind === 'error'
        ? 'fa-solid fa-circle-exclamation'
        : 'fa-solid fa-circle-info';

  const text = document.createElement('span');
  text.textContent = message;

  toast.appendChild(icon);
  toast.appendChild(text);
  container.appendChild(toast);

  window.setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.25s ease';
    window.setTimeout(() => toast.remove(), 260);
  }, 3600);
}

async function initAdmin(): Promise<void> {
  const serverDot = document.getElementById('server-status-dot');
  const serverText = document.getElementById('server-status-text');
  const saveBtn = document.getElementById('save-btn') as HTMLButtonElement | null;
  const unsavedDot = document.getElementById('unsaved-dot');
  const lastSavedLabel = document.getElementById('last-saved-label');

  const modeYtBtn = document.getElementById('mode-yt-playlist-btn') as HTMLButtonElement | null;
  const modeCustomBtn = document.getElementById('mode-custom-btn') as HTMLButtonElement | null;
  const panelYt = document.getElementById('panel-youtube-playlist');
  const panelCustom = document.getElementById('panel-custom');

  const ytPlaylistUrlInput = document.getElementById('yt-playlist-url-input') as HTMLInputElement | null;
  const ytPlaylistIdBadge = document.getElementById('yt-playlist-id-badge');
  const fetchYtPlaylistBtn = document.getElementById('fetch-yt-playlist-btn') as HTMLButtonElement | null;
  const ytPreviewSummary = document.getElementById('yt-preview-summary');
  const copyToCustomBtn = document.getElementById('copy-to-custom-btn') as HTMLButtonElement | null;
  const ytPreviewList = document.getElementById('yt-preview-list');

  const customTrackCount = document.getElementById('custom-track-count');
  const addTrackForm = document.getElementById('add-track-form') as HTMLFormElement | null;
  const addUrlInput = document.getElementById('add-url-input') as HTMLInputElement | null;
  const addTitleInput = document.getElementById('add-title-input') as HTMLInputElement | null;
  const addTrackBtn = document.getElementById('add-track-btn') as HTMLButtonElement | null;
  const toggleBulkBtn = document.getElementById('toggle-bulk-btn') as HTMLButtonElement | null;
  const clearTracksBtn = document.getElementById('clear-tracks-btn') as HTMLButtonElement | null;
  const bulkBox = document.getElementById('bulk-box');
  const bulkUrlsInput = document.getElementById('bulk-urls-input') as HTMLTextAreaElement | null;
  const importBulkBtn = document.getElementById('import-bulk-btn') as HTMLButtonElement | null;
  const closeBulkBtn = document.getElementById('close-bulk-btn') as HTMLButtonElement | null;
  const customTrackList = document.getElementById('custom-track-list');

  const playlistNameInput = document.getElementById('playlist-name-input') as HTMLInputElement | null;
  const shuffleToggle = document.getElementById('shuffle-toggle') as HTMLInputElement | null;
  const summaryMode = document.getElementById('summary-mode');
  const summaryCount = document.getElementById('summary-count');

  const exportJsonBtn = document.getElementById('export-json-btn') as HTMLButtonElement | null;
  const importJsonInput = document.getElementById('import-json-input') as HTMLInputElement | null;
  const resetDefaultBtn = document.getElementById('reset-default-btn') as HTMLButtonElement | null;

  const initialConfig = await loadPlaylistConfig();

  const initialCustomTracks = Array.isArray(initialConfig.customTracks)
    ? [...initialConfig.customTracks]
    : initialConfig.mode === 'custom'
      ? [...initialConfig.tracks]
      : [...DEFAULT_PLAYLIST_CONFIG.tracks];

  const initialYtTracks = Array.isArray(initialConfig.youtubePlaylistTracks)
    ? [...initialConfig.youtubePlaylistTracks]
    : initialConfig.mode === 'youtube-playlist'
      ? [...initialConfig.tracks]
      : [];

  const state: AdminState = {
    mode: initialConfig.mode,
    playlistName: initialConfig.playlistName,
    youtubePlaylistUrl: initialConfig.youtubePlaylistUrl,
    youtubePlaylistId: initialConfig.youtubePlaylistId,
    shuffle: initialConfig.shuffle,
    customTracks: initialCustomTracks,
    ytPreviewTracks: initialYtTracks,
    dirty: false,
    lastSavedAt: initialConfig.updatedAt > 1 ? initialConfig.updatedAt : null
  };

  let debounceSaveTimer = 0;
  let isSaving = false;
  let saveQueued = false;

  const setStatusLabel = (text: string, showUnsavedDot: boolean) => {
    state.dirty = showUnsavedDot;
    if (unsavedDot) unsavedDot.hidden = !showUnsavedDot;
    if (lastSavedLabel) lastSavedLabel.textContent = text;
  };

  const buildConfigFromState = (): PlaylistConfig => {
    const cleanListId = extractYouTubePlaylistId(state.youtubePlaylistUrl) ?? state.youtubePlaylistId;
    const effectiveMode: PlaylistMode =
      state.mode === 'youtube-playlist' && cleanListId ? 'youtube-playlist' : 'custom';
    const activeTracks = effectiveMode === 'youtube-playlist' ? state.ytPreviewTracks : state.customTracks;

    return {
      version: 2,
      mode: effectiveMode,
      playlistName:
        state.playlistName.trim() ||
        (effectiveMode === 'youtube-playlist' ? 'YouTube Playlist' : 'Shanksystem Playlist'),
      youtubePlaylistUrl:
        state.youtubePlaylistUrl.trim() ||
        (cleanListId ? `https://www.youtube.com/playlist?list=${cleanListId}` : ''),
      youtubePlaylistId: cleanListId,
      shuffle: state.shuffle,
      tracks: activeTracks.map((t) => ({ ...t })),
      customTracks: state.customTracks.map((t) => ({ ...t })),
      youtubePlaylistTracks: state.ytPreviewTracks.map((t) => ({ ...t })),
      updatedAt: Date.now()
    };
  };

  const canAutoSaveCurrentMode = (): boolean => {
    if (state.mode === 'youtube-playlist') {
      return Boolean(extractYouTubePlaylistId(state.youtubePlaylistUrl) ?? state.youtubePlaylistId);
    }
    return true;
  };

  const persistNow = async (options: { notify?: boolean; customSuccessToast?: string } = {}): Promise<void> => {
    if (debounceSaveTimer) {
      window.clearTimeout(debounceSaveTimer);
      debounceSaveTimer = 0;
    }

    if (state.mode === 'youtube-playlist' && !canAutoSaveCurrentMode()) {
      setStatusLabel('Dán link Playlist YouTube hợp lệ để lưu', true);
      if (options.notify) {
        showToast('Bạn đang chọn chế độ Playlist YouTube nhưng chưa nhập link Playlist hợp lệ.', 'error');
        ytPlaylistUrlInput?.focus();
      }
      return;
    }

    if (isSaving) {
      saveQueued = true;
      return;
    }

    isSaving = true;
    setStatusLabel('Đang tự động lưu...', true);

    const config = buildConfigFromState();
    const result = await savePlaylistConfig(config);

    isSaving = false;

    if (result.savedToServer || result.savedToBrowser) {
      state.lastSavedAt = result.config.updatedAt;
      const modeLabel = result.savedToServer ? 'Đã lưu vào dự án' : 'Đã lưu trình duyệt';
      setStatusLabel(`✓ ${modeLabel} lúc ${formatSavedTime(result.config.updatedAt)}`, false);

      if (options.customSuccessToast) {
        showToast(options.customSuccessToast, 'success');
      } else if (options.notify) {
        if (result.savedToServer) {
          showToast('Đã lưu vào public/playlist-config.json & đồng bộ trực tiếp sang trang Profile!', 'success');
        } else {
          showToast('Đã lưu trên trình duyệt & đồng bộ trang Profile (chế độ tĩnh — có thể xuất JSON).', 'info');
        }
      }
    } else {
      setStatusLabel('Lỗi khi lưu cấu hình', true);
      if (options.notify) {
        showToast('Không thể lưu cấu hình. Vui lòng thử lại.', 'error');
      }
    }

    if (saveQueued) {
      saveQueued = false;
      void persistNow();
    }
  };

  const scheduleAutoSave = (delayMs = 450) => {
    if (debounceSaveTimer) {
      window.clearTimeout(debounceSaveTimer);
    }

    if (!canAutoSaveCurrentMode()) {
      setStatusLabel('Dán link Playlist YouTube hợp lệ để lưu', true);
      return;
    }

    setStatusLabel('Đang lưu thay đổi...', true);
    debounceSaveTimer = window.setTimeout(() => {
      debounceSaveTimer = 0;
      void persistNow();
    }, delayMs);
  };

  const updateSummary = () => {
    if (summaryMode) {
      summaryMode.textContent =
        state.mode === 'youtube-playlist' ? 'YouTube Playlist (Tự đồng bộ)' : 'Danh sách tự chọn';
    }

    if (summaryCount) {
      if (state.mode === 'youtube-playlist') {
        summaryCount.textContent =
          state.ytPreviewTracks.length > 0
            ? `${state.ytPreviewTracks.length} bài (tự cập nhật theo YT)`
            : state.youtubePlaylistId
              ? 'Tự lấy từ YouTube khi phát'
              : 'Chưa gắn link';
      } else {
        summaryCount.textContent = `${state.customTracks.length} bài`;
      }
    }

    if (customTrackCount) {
      customTrackCount.textContent = `${state.customTracks.length} BÀI`;
    }

    if (ytPlaylistIdBadge) {
      ytPlaylistIdBadge.textContent = state.youtubePlaylistId ? `ID: ${state.youtubePlaylistId}` : 'CHƯA CÓ ID';
    }
  };

  const renderModeUI = () => {
    const isYt = state.mode === 'youtube-playlist';
    modeYtBtn?.classList.toggle('is-selected', isYt);
    modeYtBtn?.setAttribute('aria-checked', String(isYt));

    modeCustomBtn?.classList.toggle('is-selected', !isYt);
    modeCustomBtn?.setAttribute('aria-checked', String(!isYt));

    if (panelYt) panelYt.hidden = !isYt;
    if (panelCustom) panelCustom.hidden = isYt;

    updateSummary();
  };

  const renderYtPreviewList = () => {
    if (!ytPreviewList) return;
    ytPreviewList.textContent = '';

    if (copyToCustomBtn) {
      copyToCustomBtn.hidden = state.ytPreviewTracks.length === 0;
    }

    if (ytPreviewSummary) {
      ytPreviewSummary.textContent =
        state.ytPreviewTracks.length > 0
          ? `Tìm thấy ${state.ytPreviewTracks.length} bài trong Playlist YouTube`
          : 'Xem trước các bài trong Playlist';
    }

    if (state.ytPreviewTracks.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const icon = document.createElement('i');
      icon.className = 'fa-brands fa-youtube';
      const p = document.createElement('p');
      p.textContent = state.youtubePlaylistId
        ? 'Playlist ID đã nhận diện và tự động lưu! Bấm "Tải danh sách" nếu bạn muốn xem trước các bài.'
        : 'Dán link Playlist YouTube vào ô trên rồi bấm "Tải danh sách" để tự động lưu & áp dụng.';
      empty.appendChild(icon);
      empty.appendChild(p);
      ytPreviewList.appendChild(empty);
      updateSummary();
      return;
    }

    const fragment = document.createDocumentFragment();
    state.ytPreviewTracks.forEach((track, idx) => {
      const row = document.createElement('div');
      row.className = 'track-row';

      const idxEl = document.createElement('span');
      idxEl.className = 'track-idx';
      idxEl.textContent = padTwo(idx + 1);

      const thumb = document.createElement('div');
      thumb.className = 'track-thumb';
      if (track.thumbnail) {
        const img = document.createElement('img');
        img.src = track.thumbnail;
        img.alt = track.title;
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else {
        const icon = document.createElement('i');
        icon.className = 'fa-brands fa-youtube';
        thumb.appendChild(icon);
      }

      const meta = document.createElement('div');
      meta.className = 'track-meta';

      const title = document.createElement('div');
      title.className = 'track-title-static';
      title.textContent = track.title;
      title.title = track.title;

      const sub = document.createElement('div');
      sub.className = 'track-sub';
      const pill = document.createElement('span');
      pill.className = 'source-pill source-pill-yt';
      pill.textContent = 'YouTube';
      const subText = document.createElement('span');
      subText.className = 'track-sub-text';
      subText.textContent = track.author || track.videoId || track.url;
      sub.appendChild(pill);
      sub.appendChild(subText);

      meta.appendChild(title);
      meta.appendChild(sub);

      const actions = document.createElement('div');
      actions.className = 'track-actions';
      const openLink = document.createElement('a');
      openLink.href = track.url;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.className = 'icon-btn';
      openLink.title = 'Mở trên YouTube';
      openLink.innerHTML = '<i class="fa-solid fa-arrow-up-right-from-square"></i>';
      actions.appendChild(openLink);

      row.appendChild(idxEl);
      row.appendChild(thumb);
      row.appendChild(meta);
      row.appendChild(actions);
      fragment.appendChild(row);
    });

    ytPreviewList.appendChild(fragment);
    updateSummary();
  };

  const renderCustomTracks = () => {
    if (!customTrackList) return;
    customTrackList.textContent = '';

    if (state.customTracks.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const icon = document.createElement('i');
      icon.className = 'fa-solid fa-music';
      const p = document.createElement('p');
      p.textContent = 'Chưa có bài hát nào. Hãy dán link YouTube, Playlist YouTube hoặc link MP3 ở ô phía trên.';
      empty.appendChild(icon);
      empty.appendChild(p);
      customTrackList.appendChild(empty);
      updateSummary();
      return;
    }

    const fragment = document.createDocumentFragment();
    state.customTracks.forEach((track, idx) => {
      const row = document.createElement('div');
      row.className = 'track-row';

      const idxEl = document.createElement('span');
      idxEl.className = 'track-idx';
      idxEl.textContent = padTwo(idx + 1);

      const thumb = document.createElement('div');
      thumb.className = 'track-thumb';
      if (track.type === 'youtube' && (track.thumbnail || track.videoId)) {
        const img = document.createElement('img');
        img.src = track.thumbnail || getYouTubeThumbnail(track.videoId ?? '');
        img.alt = track.title;
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else {
        const icon = document.createElement('i');
        icon.className = 'fa-solid fa-file-audio';
        thumb.appendChild(icon);
      }

      const meta = document.createElement('div');
      meta.className = 'track-meta';

      const titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.className = 'track-title-input';
      titleInput.value = track.title;
      titleInput.setAttribute('aria-label', `Tên bài ${idx + 1}`);
      titleInput.addEventListener('change', () => {
        const nextTitle = titleInput.value.trim();
        if (nextTitle) {
          track.title = nextTitle;
          void persistNow();
        } else {
          titleInput.value = track.title;
        }
      });

      const sub = document.createElement('div');
      sub.className = 'track-sub';
      const pill = document.createElement('span');
      pill.className = track.type === 'youtube' ? 'source-pill source-pill-yt' : 'source-pill source-pill-audio';
      pill.textContent = track.type === 'youtube' ? 'YouTube' : 'Audio URL';

      const subText = document.createElement('span');
      subText.className = 'track-sub-text';
      subText.textContent = track.author || track.url;
      subText.title = track.url;

      sub.appendChild(pill);
      sub.appendChild(subText);

      meta.appendChild(titleInput);
      meta.appendChild(sub);

      const actions = document.createElement('div');
      actions.className = 'track-actions';

      const openLink = document.createElement('a');
      openLink.href = track.url;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.className = 'icon-btn';
      openLink.title = 'Mở liên kết gốc';
      openLink.innerHTML = '<i class="fa-solid fa-arrow-up-right-from-square"></i>';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'icon-btn';
      upBtn.title = 'Chuyển lên';
      upBtn.disabled = idx === 0;
      upBtn.innerHTML = '<i class="fa-solid fa-chevron-up"></i>';
      upBtn.addEventListener('click', () => {
        if (idx === 0) return;
        const [item] = state.customTracks.splice(idx, 1);
        state.customTracks.splice(idx - 1, 0, item);
        renderCustomTracks();
        void persistNow();
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'icon-btn';
      downBtn.title = 'Chuyển xuống';
      downBtn.disabled = idx === state.customTracks.length - 1;
      downBtn.innerHTML = '<i class="fa-solid fa-chevron-down"></i>';
      downBtn.addEventListener('click', () => {
        if (idx >= state.customTracks.length - 1) return;
        const [item] = state.customTracks.splice(idx, 1);
        state.customTracks.splice(idx + 1, 0, item);
        renderCustomTracks();
        void persistNow();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-btn icon-btn-danger';
      delBtn.title = 'Xóa bài';
      delBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
      delBtn.addEventListener('click', () => {
        state.customTracks.splice(idx, 1);
        renderCustomTracks();
        void persistNow();
      });

      actions.appendChild(openLink);
      actions.appendChild(upBtn);
      actions.appendChild(downBtn);
      actions.appendChild(delBtn);

      row.appendChild(idxEl);
      row.appendChild(thumb);
      row.appendChild(meta);
      row.appendChild(actions);
      fragment.appendChild(row);
    });

    customTrackList.appendChild(fragment);
    updateSummary();
  };

  const buildTrackFromInput = async (
    rawUrl: string,
    customTitle = ''
  ): Promise<{ tracks: PlaylistTrack[]; importedPlaylistTitle?: string; error?: string }> => {
    const cleaned = rawUrl.trim();
    if (!cleaned) return { tracks: [], error: 'Vui lòng nhập đường dẫn nhạc.' };

    const videoId = extractYouTubeVideoId(cleaned);
    const playlistId = extractYouTubePlaylistId(cleaned);

    // Pure YouTube playlist link (no specific videoId) -> import all tracks from playlist
    if (!videoId && playlistId) {
      const preview = await fetchYouTubePlaylistPreview(playlistId);
      if (!preview || preview.tracks.length === 0) {
        return {
          tracks: [],
          error:
            'Không lấy được danh sách bài từ link Playlist này. Hãy thử dán ở tab "Theo Playlist YouTube" hoặc kiểm tra chế độ Công khai/Không công khai.'
        };
      }
      return {
        tracks: preview.tracks.map((t) => ({ ...t, id: createTrackId('yt') })),
        importedPlaylistTitle: preview.playlistTitle
      };
    }

    if (videoId) {
      const meta = customTitle.trim() ? null : await fetchYouTubeTrackMeta(videoId);
      const title = customTitle.trim() || meta?.title || `YouTube (${videoId})`;
      return {
        tracks: [
          {
            id: createTrackId('yt'),
            type: 'youtube',
            videoId,
            url: `https://www.youtube.com/watch?v=${videoId}`,
            title,
            author: meta?.author,
            thumbnail: meta?.thumbnail || getYouTubeThumbnail(videoId)
          }
        ]
      };
    }

    if (isValidHttpUrl(cleaned)) {
      return {
        tracks: [
          {
            id: createTrackId('audio'),
            type: 'audio',
            url: cleaned,
            title: customTitle.trim() || deriveTitleFromUrl(cleaned)
          }
        ]
      };
    }

    return {
      tracks: [],
      error: 'Link không hợp lệ. Hãy nhập link YouTube (video/playlist) hoặc URL file nhạc (https://...).'
    };
  };

  // Check local Vite admin server status
  const serverAvailable = await checkAdminServerAvailable();
  if (serverDot && serverText) {
    if (serverAvailable) {
      serverDot.classList.add('is-online');
      serverText.textContent = 'Tự động lưu vào dự án (Local Server)';
    } else {
      serverDot.classList.add('is-browser-only');
      serverText.textContent = 'Chế độ tĩnh (Lưu trình duyệt + Xuất JSON)';
    }
  }

  // Hydrate form inputs
  if (ytPlaylistUrlInput) ytPlaylistUrlInput.value = state.youtubePlaylistUrl;
  if (playlistNameInput) playlistNameInput.value = state.playlistName;
  if (shuffleToggle) shuffleToggle.checked = state.shuffle;

  renderModeUI();
  renderYtPreviewList();
  renderCustomTracks();
  setStatusLabel(
    state.lastSavedAt ? `✓ Đã lưu lúc ${formatSavedTime(state.lastSavedAt)}` : 'Tự động lưu đang bật',
    false
  );

  // Mode Switching
  modeYtBtn?.addEventListener('click', () => {
    if (state.mode === 'youtube-playlist') return;
    state.mode = 'youtube-playlist';
    renderModeUI();
    if (canAutoSaveCurrentMode()) {
      void persistNow({ customSuccessToast: 'Đã chuyển sang chế độ Playlist YouTube & tự động lưu!' });
    } else {
      setStatusLabel('Dán link Playlist YouTube hợp lệ để lưu', true);
    }
  });

  modeCustomBtn?.addEventListener('click', () => {
    if (state.mode === 'custom') return;
    state.mode = 'custom';
    renderModeUI();
    void persistNow({ customSuccessToast: 'Đã chuyển sang Danh sách tự chọn & tự động lưu!' });
  });

  // YouTube Playlist Input & Fetch
  ytPlaylistUrlInput?.addEventListener('input', () => {
    state.youtubePlaylistUrl = ytPlaylistUrlInput.value.trim();
    state.youtubePlaylistId = extractYouTubePlaylistId(state.youtubePlaylistUrl) ?? '';
    updateSummary();
    if (state.youtubePlaylistId) {
      scheduleAutoSave(600);
    } else {
      setStatusLabel('Dán link Playlist YouTube hợp lệ để lưu', true);
    }
  });

  fetchYtPlaylistBtn?.addEventListener('click', () => {
    void (async () => {
      const rawUrl = ytPlaylistUrlInput?.value.trim() ?? '';
      const listId = extractYouTubePlaylistId(rawUrl);
      if (!listId) {
        showToast('Link Playlist YouTube chưa hợp lệ (cần có tham số list=...).', 'error');
        return;
      }

      state.youtubePlaylistUrl = rawUrl;
      state.youtubePlaylistId = listId;
      updateSummary();

      fetchYtPlaylistBtn.disabled = true;
      fetchYtPlaylistBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>Đang tải...</span>';

      const preview = await fetchYouTubePlaylistPreview(listId);

      fetchYtPlaylistBtn.disabled = false;
      fetchYtPlaylistBtn.innerHTML = '<i class="fa-solid fa-rotate"></i><span>Tải danh sách</span>';

      if (preview && preview.tracks.length > 0) {
        state.ytPreviewTracks = preview.tracks;
        if (preview.playlistTitle && playlistNameInput) {
          state.playlistName = preview.playlistTitle;
          playlistNameInput.value = preview.playlistTitle;
        }
        renderYtPreviewList();
        await persistNow({
          customSuccessToast: `Đã tải ${preview.tracks.length} bài từ YouTube Playlist & tự động lưu!`
        });
      } else {
        state.ytPreviewTracks = [];
        renderYtPreviewList();
        await persistNow();
        showToast(
          'Đã nhận & tự động lưu Playlist ID! Trang Profile sẽ phát trực tiếp qua YouTube.',
          'info'
        );
      }
    })();
  });

  copyToCustomBtn?.addEventListener('click', () => {
    if (state.ytPreviewTracks.length === 0) return;
    state.customTracks = state.ytPreviewTracks.map((t) => ({ ...t, id: createTrackId('yt') }));
    state.mode = 'custom';
    renderModeUI();
    renderCustomTracks();
    void persistNow({
      customSuccessToast: `Đã chuyển ${state.customTracks.length} bài sang Danh sách tự chọn & tự động lưu!`
    });
  });

  // Add single track
  addTrackForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    void (async () => {
      const urlVal = addUrlInput?.value.trim() ?? '';
      const titleVal = addTitleInput?.value.trim() ?? '';
      if (!urlVal) return;

      if (addTrackBtn) {
        addTrackBtn.disabled = true;
        addTrackBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>Đang xử lý...</span>';
      }

      const result = await buildTrackFromInput(urlVal, titleVal);

      if (addTrackBtn) {
        addTrackBtn.disabled = false;
        addTrackBtn.innerHTML = '<i class="fa-solid fa-plus"></i><span>Thêm vào danh sách</span>';
      }

      if (result.error) {
        showToast(result.error, 'error');
        return;
      }

      state.customTracks.push(...result.tracks);
      if (addUrlInput) addUrlInput.value = '';
      if (addTitleInput) addTitleInput.value = '';
      renderCustomTracks();

      await persistNow({
        customSuccessToast:
          result.tracks.length > 1
            ? `Đã nhập & lưu ${result.tracks.length} bài từ Playlist YouTube!`
            : `Đã thêm & lưu: ${result.tracks[0].title}`
      });
    })();
  });

  // Bulk add
  toggleBulkBtn?.addEventListener('click', () => {
    if (!bulkBox) return;
    bulkBox.hidden = !bulkBox.hidden;
    if (!bulkBox.hidden) bulkUrlsInput?.focus();
  });

  closeBulkBtn?.addEventListener('click', () => {
    if (bulkBox) bulkBox.hidden = true;
  });

  importBulkBtn?.addEventListener('click', () => {
    void (async () => {
      const lines = (bulkUrlsInput?.value ?? '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      if (lines.length === 0) {
        showToast('Hãy dán ít nhất 1 đường dẫn.', 'error');
        return;
      }

      importBulkBtn.disabled = true;
      importBulkBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>Đang nhập...</span>';

      const results = await Promise.all(lines.map((line) => buildTrackFromInput(line)));
      let addedCount = 0;
      let failedCount = 0;

      for (const res of results) {
        if (res.tracks.length > 0) {
          state.customTracks.push(...res.tracks);
          addedCount += res.tracks.length;
        } else {
          failedCount++;
        }
      }

      importBulkBtn.disabled = false;
      importBulkBtn.innerHTML = '<i class="fa-solid fa-file-import"></i><span>Nhập tất cả link</span>';

      if (addedCount > 0) {
        if (bulkUrlsInput) bulkUrlsInput.value = '';
        if (bulkBox) bulkBox.hidden = true;
        renderCustomTracks();
        await persistNow({
          customSuccessToast:
            failedCount > 0
              ? `Đã thêm & lưu ${addedCount} bài (${failedCount} dòng không hợp lệ bị bỏ qua).`
              : `Đã thêm & lưu ${addedCount} bài hát vào danh sách!`
        });
      } else {
        showToast('Không có link hợp lệ nào được tìm thấy.', 'error');
      }
    })();
  });

  clearTracksBtn?.addEventListener('click', () => {
    if (state.customTracks.length === 0) return;
    if (!window.confirm(`Xóa toàn bộ ${state.customTracks.length} bài trong danh sách tự chọn?`)) return;
    state.customTracks = [];
    renderCustomTracks();
    void persistNow({ customSuccessToast: 'Đã xóa danh sách bài hát & tự động lưu.' });
  });

  // Settings
  playlistNameInput?.addEventListener('input', () => {
    state.playlistName = playlistNameInput.value;
    scheduleAutoSave(450);
  });

  shuffleToggle?.addEventListener('change', () => {
    state.shuffle = shuffleToggle.checked;
    void persistNow();
  });

  // Manual Save & Sync button (always forces immediate save & shows confirmation)
  saveBtn?.addEventListener('click', () => {
    void (async () => {
      if (state.mode === 'custom' && state.customTracks.length === 0) {
        showToast('Danh sách đang trống. Hãy thêm ít nhất 1 bài hát trước khi lưu.', 'error');
        addUrlInput?.focus();
        return;
      }
      saveBtn.disabled = true;
      await persistNow({ notify: true });
      saveBtn.disabled = false;
    })();
  });

  // Export / Import / Reset
  exportJsonBtn?.addEventListener('click', () => {
    const config = buildConfigFromState();
    const blob = new Blob([`${JSON.stringify(config, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'playlist-config.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Đã tải xuống file playlist-config.json.', 'success');
  });

  importJsonInput?.addEventListener('change', () => {
    const file = importJsonInput.files?.[0];
    if (!file) return;

    void (async () => {
      try {
        const text = await file.text();
        const parsed = normalizePlaylistConfig(JSON.parse(text));
        if (!parsed) {
          showToast('File JSON không đúng định dạng cấu hình playlist.', 'error');
          return;
        }

        state.mode = parsed.mode;
        state.playlistName = parsed.playlistName;
        state.youtubePlaylistUrl = parsed.youtubePlaylistUrl;
        state.youtubePlaylistId = parsed.youtubePlaylistId;
        state.shuffle = parsed.shuffle;
        state.customTracks = Array.isArray(parsed.customTracks)
          ? [...parsed.customTracks]
          : parsed.mode === 'custom'
            ? [...parsed.tracks]
            : state.customTracks;
        state.ytPreviewTracks = Array.isArray(parsed.youtubePlaylistTracks)
          ? [...parsed.youtubePlaylistTracks]
          : parsed.mode === 'youtube-playlist'
            ? [...parsed.tracks]
            : state.ytPreviewTracks;

        if (ytPlaylistUrlInput) ytPlaylistUrlInput.value = state.youtubePlaylistUrl;
        if (playlistNameInput) playlistNameInput.value = state.playlistName;
        if (shuffleToggle) shuffleToggle.checked = state.shuffle;

        renderModeUI();
        renderYtPreviewList();
        renderCustomTracks();
        await persistNow({ customSuccessToast: 'Đã nhập cấu hình JSON & tự động áp dụng!' });
      } catch {
        showToast('Không thể đọc file JSON này.', 'error');
      } finally {
        importJsonInput.value = '';
      }
    })();
  });

  resetDefaultBtn?.addEventListener('click', () => {
    if (!window.confirm('Khôi phục lại 5 bài YouTube mặc định ban đầu?')) return;
    state.mode = DEFAULT_PLAYLIST_CONFIG.mode;
    state.playlistName = DEFAULT_PLAYLIST_CONFIG.playlistName;
    state.youtubePlaylistUrl = '';
    state.youtubePlaylistId = '';
    state.shuffle = false;
    state.customTracks = DEFAULT_PLAYLIST_CONFIG.tracks.map((t) => ({ ...t }));
    state.ytPreviewTracks = [];

    if (ytPlaylistUrlInput) ytPlaylistUrlInput.value = '';
    if (playlistNameInput) playlistNameInput.value = state.playlistName;
    if (shuffleToggle) shuffleToggle.checked = false;

    renderModeUI();
    renderYtPreviewList();
    renderCustomTracks();
    void persistNow({ customSuccessToast: 'Đã khôi phục danh sách mặc định & tự động lưu!' });
  });

  // Flush pending debounced edits to localStorage synchronously if tab closes mid-typing
  window.addEventListener('beforeunload', () => {
    if (debounceSaveTimer && canAutoSaveCurrentMode()) {
      try {
        window.localStorage.setItem(PLAYLIST_STORAGE_KEY, JSON.stringify(buildConfigFromState()));
      } catch {
        // Ignore
      }
    }
  });

  // Keyboard shortcut Ctrl+S to force save
  window.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveBtn?.click();
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void initAdmin(), { once: true });
} else {
  void initAdmin();
}
