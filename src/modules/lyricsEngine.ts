export interface LyricLine {
  time: number;
  endTime?: number;
  text: string;
}

export interface LyricsTrackInfo {
  title: string;
  author?: string;
  videoId?: string;
  duration?: number;
}

export interface LyricsElements {
  visualizerCard: HTMLElement | null;
  stage: HTMLElement | null;
  viewport: HTMLElement | null;
  track: HTMLElement | null;
  onSeek?: (seconds: number) => void;
}

export interface LyricsController {
  loadTrack: (track: LyricsTrackInfo) => void;
  updateTime: (timeSec: number, durationSec?: number) => void;
  clear: () => void;
}

interface LyricsResult {
  found: boolean;
  synced: boolean;
  source: string;
  lines: LyricLine[];
}

function cleanTitleForClientSearch(rawTitle: string): string[] {
  const base = rawTitle
    .replace(/\[[^\]]*(official|mv|m\/v|lyric|audio|video|visualizer|vietsub|engsub|4k|hd|full|live|prod)[^\]]*\]/gi, ' ')
    .replace(/\([^)]*(official|mv|m\/v|lyric|audio|video|visualizer|vietsub|engsub|4k|hd|full|live|prod)[^)]*\)/gi, ' ')
    .replace(/\b(official\s+(music\s+video|video|audio|lyric\s+video|visualizer)|music\s+video|lyric\s+video|vietsub|engsub|m\/v|4k|hd)\b/gi, ' ')
    .replace(/\((?:ft\.?|feat\.?)[^)]*\)/gi, ' ')
    .replace(/\b(?:ft\.?|feat\.?)\s+[^-|/•]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const queries: string[] = [];
  const pushUnique = (q: string) => {
    const cleaned = q.replace(/^[\s\-|/•–—:]+|[\s\-|/•–—:]+$/g, '').replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 2 && !queries.some((x) => x.toLowerCase() === cleaned.toLowerCase())) {
      queries.push(cleaned);
    }
  };

  pushUnique(base.replace(/[|/•–—]/g, ' '));
  const parts = base.split(/\s*[|/•–—]\s*|\s+-\s+/).map((s) => s.trim()).filter((s) => s.length >= 2);
  if (parts.length >= 2) {
    pushUnique(`${parts[0]} ${parts[1]}`);
    pushUnique(parts[1]);
  }
  return queries.slice(0, 3);
}

function parseClientLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const row of lrc.split(/\r?\n/)) {
    const matches = [...row.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    if (matches.length === 0) continue;
    const text = row.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim();
    if (!text) continue;
    for (const m of matches) {
      const min = Number(m[1]);
      const sec = Number(m[2]);
      const fracRaw = m[3] ?? '0';
      const frac = fracRaw.length === 3 ? Number(fracRaw) / 1000 : Number(fracRaw) / Math.pow(10, fracRaw.length);
      const time = min * 60 + sec + (Number.isFinite(frac) ? frac : 0);
      if (Number.isFinite(time)) lines.push({ time, text });
    }
  }
  lines.sort((a, b) => a.time - b.time);
  return lines;
}

async function fetchLyricsFallbackFromLrclib(track: LyricsTrackInfo): Promise<LyricsResult> {
  const queries = cleanTitleForClientSearch(
    track.author && !track.title.toLowerCase().includes(track.author.toLowerCase())
      ? `${track.title} ${track.author}`
      : track.title
  );

  for (const q of queries) {
    try {
      const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) continue;
      const list = (await res.json()) as Array<{
        duration?: number;
        syncedLyrics?: string | null;
        plainLyrics?: string | null;
      }>;
      if (!Array.isArray(list) || list.length === 0) continue;

      const withSynced = list.filter((i) => typeof i.syncedLyrics === 'string' && i.syncedLyrics.trim());
      if (withSynced.length > 0) {
        const dur = track.duration ?? 0;
        const best =
          dur > 0
            ? [...withSynced].sort(
                (a, b) =>
                  Math.abs((a.duration ?? 9999) - dur) - Math.abs((b.duration ?? 9999) - dur)
              )[0]
            : withSynced[0];
        const parsed = parseClientLrc(best.syncedLyrics ?? '');
        if (parsed.length >= 3) {
          return { found: true, synced: true, source: 'lrclib', lines: parsed };
        }
      }
    } catch {
      // Try next query
    }
  }

  return { found: false, synced: false, source: 'none', lines: [] };
}

async function fetchSubtitles(track: LyricsTrackInfo): Promise<LyricsResult> {
  const params = new URLSearchParams();
  if (track.title) params.set('title', track.title);
  if (track.author) params.set('author', track.author);
  if (track.videoId) params.set('videoId', track.videoId);
  if (track.duration && track.duration > 0) params.set('duration', Math.round(track.duration).toString());

  try {
    const res = await fetch(`/api/lyrics?${params.toString()}`, { cache: 'no-store' });
    if (res.ok) {
      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const data = (await res.json()) as Partial<LyricsResult> & { ok?: boolean };
        if (data.ok) {
          return {
            found: Boolean(data.found),
            synced: Boolean(data.synced),
            source: typeof data.source === 'string' ? data.source : 'none',
            lines: Array.isArray(data.lines) ? data.lines : []
          };
        }
      }
    }
  } catch {
    // Fallback below for static deployments
  }

  return fetchLyricsFallbackFromLrclib(track);
}

function findActiveLineIndex(lines: readonly LyricLine[], timeSec: number): number {
  if (lines.length === 0 || timeSec < lines[0].time) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let ans = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= timeSec) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return ans;
}

export function initLyricsEngine(els: LyricsElements): LyricsController {
  const { visualizerCard, stage, viewport, track, onSeek } = els;

  const clientCache = new Map<string, LyricsResult>();

  let currentKey = '';
  let requestSeq = 0;
  let lines: LyricLine[] = [];
  let rowElements: HTMLElement[] = [];
  let hasIntroRow = false;
  let activeStateKey = '';
  let prevVisualIdx = -1;
  let activeRowEl: HTMLElement | null = null;
  let lastTimeSec = 0;
  let hasLyrics = false;

  visualizerCard?.classList.add('has-lyrics');
  if (stage) stage.hidden = false;

  const centerOnRow = (targetRow: HTMLElement | null, instant = false) => {
    if (!viewport || !track || !targetRow) return;
    const viewportH = viewport.clientHeight;
    if (viewportH <= 0) return;

    const rowCenter = targetRow.offsetTop + targetRow.offsetHeight / 2;
    const translateY = Math.round(viewportH / 2 - rowCenter);

    if (instant) {
      track.classList.add('no-transition');
      track.style.transform = `translate3d(0, ${translateY}px, 0)`;
      void track.offsetHeight;
      window.requestAnimationFrame(() => {
        track.classList.remove('no-transition');
      });
    } else {
      track.style.transform = `translate3d(0, ${translateY}px, 0)`;
    }
  };

  const renderPlaceholder = (message: string) => {
    if (!track) return;
    rowElements = [];
    hasIntroRow = false;
    activeRowEl = null;
    activeStateKey = '';
    prevVisualIdx = -1;

    track.textContent = '';
    const row = document.createElement('div');
    row.className = 'lyrics-row is-active is-muted';
    row.textContent = message;
    track.appendChild(row);
    activeRowEl = row;

    centerOnRow(row, true);
  };

  const buildTrackDom = () => {
    if (!track) return;
    track.textContent = '';
    rowElements = [];
    hasIntroRow = lines.length > 0 && lines[0].time > 2;

    const fragment = document.createDocumentFragment();

    if (hasIntroRow) {
      const introEl = document.createElement('div');
      introEl.className = 'lyrics-row lyrics-interlude';
      introEl.setAttribute('aria-hidden', 'true');
      introEl.innerHTML = '<span></span><span></span><span></span>';
      fragment.appendChild(introEl);
      rowElements.push(introEl);
    }

    lines.forEach((line) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lyrics-row';
      btn.textContent = line.text;
      btn.title = 'Nhấn để tua tới câu này';
      btn.addEventListener('click', () => {
        onSeek?.(Math.max(0, line.time));
      });
      fragment.appendChild(btn);
      rowElements.push(btn);
    });

    track.appendChild(fragment);
  };

  const renderAtTime = (timeSec: number, instant = false) => {
    if (!hasLyrics || lines.length === 0 || rowElements.length === 0) return;

    const lineIdx = findActiveLineIndex(lines, timeSec);
    const activeLine = lineIdx >= 0 ? lines[lineIdx] : null;
    const isGap =
      activeLine !== null &&
      typeof activeLine.endTime === 'number' &&
      timeSec > activeLine.endTime + 2.4 &&
      (lineIdx + 1 >= lines.length || timeSec < lines[lineIdx + 1].time);

    const visualIdx = lineIdx < 0 ? 0 : lineIdx + (hasIntroRow ? 1 : 0);
    const stateKey = isGap ? `gap-${visualIdx}` : `row-${visualIdx}`;
    if (!instant && stateKey === activeStateKey) return;
    activeStateKey = stateKey;

    // Chỉ cập nhật class cho các dòng cũ & mới trong phạm vi lân cận thay vì duyệt toàn bộ >100 phần tử
    const touched = new Set<number>();
    if (prevVisualIdx >= 0) {
      for (let d = -2; d <= 2; d++) {
        const i = prevVisualIdx + d;
        if (i >= 0 && i < rowElements.length) touched.add(i);
      }
    }
    for (let d = -2; d <= 2; d++) {
      const i = visualIdx + d;
      if (i >= 0 && i < rowElements.length) touched.add(i);
    }

    touched.forEach((idx) => {
      const el = rowElements[idx];
      const diff = idx - visualIdx;
      el.classList.toggle('is-active', diff === 0 && !isGap);
      el.classList.toggle('is-gap-active', diff === 0 && isGap);
      el.classList.toggle('is-past', diff === -1);
      el.classList.toggle('is-upcoming', diff === 1);
    });

    prevVisualIdx = visualIdx;
    activeRowEl = rowElements[visualIdx] ?? rowElements[0] ?? null;
    centerOnRow(activeRowEl, instant);
  };

  const updateTime = (timeSec: number) => {
    lastTimeSec = timeSec;
    if (!hasLyrics || lines.length === 0) return;
    renderAtTime(timeSec, false);
  };

  const loadTrack = (trackInfo: LyricsTrackInfo) => {
    const cleanTitle = trackInfo.title.trim();
    if (!cleanTitle || /^Chưa có bài hát|^Lỗi phát nhạc|^Đang tải nhạc/i.test(cleanTitle)) {
      return;
    }

    const key = trackInfo.videoId ? `yt:${trackInfo.videoId}` : `title:${cleanTitle.toLowerCase()}`;
    if (key === currentKey) return;

    currentKey = key;
    requestSeq += 1;
    const mySeq = requestSeq;

    lines = [];
    hasLyrics = false;
    activeStateKey = '';
    renderPlaceholder('Đang tải phụ đề...');

    const applyResult = (result: LyricsResult) => {
      if (mySeq !== requestSeq) return;
      if (result.found && result.lines.length > 0) {
        lines = result.lines;
        hasLyrics = true;
        activeStateKey = '';
        prevVisualIdx = -1;
        buildTrackDom();
        window.requestAnimationFrame(() => {
          renderAtTime(lastTimeSec, true);
        });
      } else {
        lines = [];
        hasLyrics = false;
        renderPlaceholder('Chưa có phụ đề cho bài này');
      }
    };

    const cached = clientCache.get(key);
    if (cached) {
      applyResult(cached);
      return;
    }

    void fetchSubtitles(trackInfo).then((result) => {
      clientCache.set(key, result);
      applyResult(result);
    });
  };

  const clear = () => {
    currentKey = '';
    requestSeq += 1;
    lines = [];
    hasLyrics = false;
    activeStateKey = '';
    renderPlaceholder('Phụ đề sẽ hiển thị khi phát nhạc');
  };

  if (viewport && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (activeRowEl) {
        centerOnRow(activeRowEl, true);
      }
    });
    ro.observe(viewport);
  }

  renderPlaceholder('Phụ đề sẽ hiển thị khi phát nhạc');

  return { loadTrack, updateTime, clear };
}
