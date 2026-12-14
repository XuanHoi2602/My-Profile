export type TrackSourceType = 'youtube' | 'audio';

export interface PlaylistTrack {
  id: string;
  type: TrackSourceType;
  title: string;
  url: string;
  videoId?: string;
  author?: string;
  thumbnail?: string;
}

export type PlaylistMode = 'youtube-playlist' | 'custom';

export interface PlaylistConfig {
  version: 2;
  mode: PlaylistMode;
  playlistName: string;
  youtubePlaylistUrl: string;
  youtubePlaylistId: string;
  shuffle: boolean;
  tracks: PlaylistTrack[];
  customTracks?: PlaylistTrack[];
  youtubePlaylistTracks?: PlaylistTrack[];
  updatedAt: number;
}

export interface SavePlaylistResult {
  savedToServer: boolean;
  savedToBrowser: boolean;
  config: PlaylistConfig;
}

export interface YouTubeTrackMeta {
  videoId: string;
  title: string;
  author?: string;
  thumbnail?: string;
}

export interface YouTubePlaylistPreview {
  playlistId: string;
  playlistTitle?: string;
  tracks: PlaylistTrack[];
  source?: string;
}

export const PLAYLIST_STORAGE_KEY = 'shanksystem_playlist_config_v2';
export const PLAYLIST_BROADCAST_CHANNEL = 'shanksystem-playlist-sync';

const YT_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const YT_PLAYLIST_ID_RE = /^(PL|OLAK5uy_|RD|UU|LL|FL|WL|EL)[a-zA-Z0-9_-]{8,}$/;

export function getYouTubeThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;
}

export function createTrackId(prefix = 'track'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function extractYouTubeVideoId(rawInput: string): string | null {
  const input = rawInput.trim();
  if (!input) return null;

  if (YT_VIDEO_ID_RE.test(input)) {
    return input;
  }

  try {
    const normalized = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const candidate = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return YT_VIDEO_ID_RE.test(candidate) ? candidate : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      const vParam = url.searchParams.get('v');
      if (vParam && YT_VIDEO_ID_RE.test(vParam)) {
        return vParam;
      }

      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
        const candidate = parts[1];
        return YT_VIDEO_ID_RE.test(candidate) ? candidate : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function extractYouTubePlaylistId(rawInput: string): string | null {
  const input = rawInput.trim();
  if (!input) return null;

  if (YT_PLAYLIST_ID_RE.test(input)) {
    return input;
  }

  try {
    const normalized = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtu.be' ||
      host === 'youtube-nocookie.com'
    ) {
      const list = url.searchParams.get('list');
      if (list && /^[a-zA-Z0-9_-]{10,}$/.test(list)) {
        return list;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function isValidHttpUrl(rawInput: string): boolean {
  try {
    const url = new URL(rawInput.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function deriveTitleFromUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    const segment = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() ?? '');
    const cleaned = segment.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim();
    return cleaned || url.hostname;
  } catch {
    return 'External Track';
  }
}

export const DEFAULT_PLAYLIST_CONFIG: PlaylistConfig = {
  version: 2,
  mode: 'custom',
  playlistName: 'Shanksystem Playlist',
  youtubePlaylistUrl: '',
  youtubePlaylistId: '',
  shuffle: false,
  tracks: [
    {
      id: 'yt-xypzmu5mMPY',
      type: 'youtube',
      videoId: 'xypzmu5mMPY',
      url: 'https://www.youtube.com/watch?v=xypzmu5mMPY',
      title: 'SƠN TÙNG M-TP | MUỘN RỒI MÀ SAO CÒN',
      author: 'Sơn Tùng M-TP Official',
      thumbnail: getYouTubeThumbnail('xypzmu5mMPY')
    },
    {
      id: 'yt-abPmZCZZrFA',
      type: 'youtube',
      videoId: 'abPmZCZZrFA',
      url: 'https://www.youtube.com/watch?v=abPmZCZZrFA',
      title: 'SƠN TÙNG M-TP | ĐỪNG LÀM TRÁI TIM ANH ĐAU',
      author: 'Sơn Tùng M-TP Official',
      thumbnail: getYouTubeThumbnail('abPmZCZZrFA')
    },
    {
      id: 'yt-T7ksmtaVeOk',
      type: 'youtube',
      videoId: 'T7ksmtaVeOk',
      url: 'https://www.youtube.com/watch?v=T7ksmtaVeOk',
      title: 'Low G | In Love (ft. JustaTee)',
      author: 'Low G',
      thumbnail: getYouTubeThumbnail('T7ksmtaVeOk')
    },
    {
      id: 'yt-f-VsoLm4i5c',
      type: 'youtube',
      videoId: 'f-VsoLm4i5c',
      url: 'https://www.youtube.com/watch?v=f-VsoLm4i5c',
      title: 'Từng Ngày Yêu Em / buitruonglinh',
      author: 'buitruonglinh',
      thumbnail: getYouTubeThumbnail('f-VsoLm4i5c')
    },
    {
      id: 'yt-cthtCRmTcgA',
      type: 'youtube',
      videoId: 'cthtCRmTcgA',
      url: 'https://www.youtube.com/watch?v=cthtCRmTcgA',
      title: 'VSTRA - Ai Ngoài Anh (Official Audio)',
      author: 'VSTRA',
      thumbnail: getYouTubeThumbnail('cthtCRmTcgA')
    }
  ],
  updatedAt: 1
};

function sanitizeTrack(item: unknown, idx: number): PlaylistTrack | null {
  if (!item || typeof item !== 'object') return null;
  const record = item as Record<string, unknown>;
  const rawUrl = typeof record.url === 'string' ? record.url.trim() : '';
  const rawVideoId = typeof record.videoId === 'string' ? record.videoId.trim() : '';
  const detectedVideoId = rawVideoId || extractYouTubeVideoId(rawUrl) || '';

  const type: TrackSourceType =
    record.type === 'audio' ? 'audio' : detectedVideoId ? 'youtube' : record.type === 'youtube' ? 'youtube' : 'audio';

  if (type === 'youtube') {
    const videoId = detectedVideoId;
    if (!videoId || !YT_VIDEO_ID_RE.test(videoId)) return null;
    const url = rawUrl || `https://www.youtube.com/watch?v=${videoId}`;
    const title =
      typeof record.title === 'string' && record.title.trim() ? record.title.trim() : `YouTube Track #${idx + 1}`;
    const author = typeof record.author === 'string' && record.author.trim() ? record.author.trim() : undefined;
    const thumbnail =
      typeof record.thumbnail === 'string' && record.thumbnail.trim()
        ? record.thumbnail.trim()
        : getYouTubeThumbnail(videoId);

    return {
      id: typeof record.id === 'string' && record.id.trim() ? record.id.trim() : `yt-${videoId}-${idx}`,
      type: 'youtube',
      videoId,
      url,
      title,
      author,
      thumbnail
    };
  }

  if (!rawUrl || !isValidHttpUrl(rawUrl)) return null;
  const title =
    typeof record.title === 'string' && record.title.trim() ? record.title.trim() : deriveTitleFromUrl(rawUrl);

  return {
    id: typeof record.id === 'string' && record.id.trim() ? record.id.trim() : `audio-${idx}`,
    type: 'audio',
    url: rawUrl,
    title,
    author: typeof record.author === 'string' && record.author.trim() ? record.author.trim() : undefined
  };
}

export function normalizePlaylistConfig(raw: unknown): PlaylistConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;

  const youtubePlaylistUrl = typeof data.youtubePlaylistUrl === 'string' ? data.youtubePlaylistUrl.trim() : '';
  const youtubePlaylistId =
    typeof data.youtubePlaylistId === 'string' && data.youtubePlaylistId.trim()
      ? data.youtubePlaylistId.trim()
      : extractYouTubePlaylistId(youtubePlaylistUrl) ?? '';

  const mode: PlaylistMode =
    data.mode === 'youtube-playlist' && youtubePlaylistId ? 'youtube-playlist' : 'custom';

  const playlistName =
    typeof data.playlistName === 'string' && data.playlistName.trim()
      ? data.playlistName.trim()
      : mode === 'youtube-playlist'
        ? 'YouTube Playlist'
        : 'Shanksystem Playlist';

  const tracksRaw = Array.isArray(data.tracks) ? data.tracks : [];
  const tracks = tracksRaw
    .map((item, idx) => sanitizeTrack(item, idx))
    .filter((item): item is PlaylistTrack => item !== null);

  const customTracksRaw = Array.isArray(data.customTracks) ? data.customTracks : null;
  const customTracks = customTracksRaw
    ? customTracksRaw
        .map((item, idx) => sanitizeTrack(item, idx))
        .filter((item): item is PlaylistTrack => item !== null)
    : undefined;

  const youtubePlaylistTracksRaw = Array.isArray(data.youtubePlaylistTracks) ? data.youtubePlaylistTracks : null;
  const youtubePlaylistTracks = youtubePlaylistTracksRaw
    ? youtubePlaylistTracksRaw
        .map((item, idx) => sanitizeTrack(item, idx))
        .filter((item): item is PlaylistTrack => item !== null)
    : undefined;

  const updatedAt =
    typeof data.updatedAt === 'number' && Number.isFinite(data.updatedAt) ? data.updatedAt : Date.now();

  return {
    version: 2,
    mode,
    playlistName,
    youtubePlaylistUrl:
      youtubePlaylistUrl ||
      (youtubePlaylistId ? `https://www.youtube.com/playlist?list=${youtubePlaylistId}` : ''),
    youtubePlaylistId,
    shuffle: Boolean(data.shuffle),
    tracks,
    ...(customTracks ? { customTracks } : {}),
    ...(youtubePlaylistTracks ? { youtubePlaylistTracks } : {}),
    updatedAt
  };
}

function readLocalConfig(): PlaylistConfig | null {
  try {
    const raw = window.localStorage.getItem(PLAYLIST_STORAGE_KEY);
    if (!raw) return null;
    return normalizePlaylistConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function fetchRemoteConfig(): Promise<PlaylistConfig | null> {
  const isSubpage = /\/shanksystem(?:\/(?:index\.html)?)?$/i.test(window.location.pathname);
  const staticConfigPath = isSubpage ? '../playlist-config.json' : './playlist-config.json';
  const endpoints = [`/api/playlist?t=${Date.now()}`, `${staticConfigPath}?t=${Date.now()}`];

  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      if (!response.ok) continue;
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json') && !endpoint.includes('.json')) continue;
      const json: unknown = await response.json();
      const parsed = normalizePlaylistConfig(json);
      if (parsed) return parsed;
    } catch {
      // Try next source
    }
  }

  return null;
}

export async function loadPlaylistConfig(): Promise<PlaylistConfig> {
  const [remote, local] = await Promise.all([fetchRemoteConfig(), Promise.resolve(readLocalConfig())]);

  if (remote && local) {
    return local.updatedAt > remote.updatedAt ? local : remote;
  }
  if (remote) return remote;
  if (local) return local;
  return { ...DEFAULT_PLAYLIST_CONFIG, tracks: [...DEFAULT_PLAYLIST_CONFIG.tracks] };
}

export async function savePlaylistConfig(input: PlaylistConfig): Promise<SavePlaylistResult> {
  const config: PlaylistConfig = {
    ...(normalizePlaylistConfig(input) ?? DEFAULT_PLAYLIST_CONFIG),
    updatedAt: Date.now()
  };

  let savedToBrowser = false;
  try {
    window.localStorage.setItem(PLAYLIST_STORAGE_KEY, JSON.stringify(config));
    savedToBrowser = true;
  } catch {
    savedToBrowser = false;
  }

  let savedToServer = false;
  try {
    const res = await fetch('/api/playlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config)
    });
    savedToServer = res.ok;
  } catch {
    savedToServer = false;
  }

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(PLAYLIST_BROADCAST_CHANNEL);
      channel.postMessage({ type: 'playlist-updated', config });
      channel.close();
    } catch {
      // Ignore broadcast errors
    }
  }

  return { savedToServer, savedToBrowser, config };
}

export function subscribePlaylistUpdates(onUpdate: (config: PlaylistConfig) => void): () => void {
  const cleanups: Array<() => void> = [];

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(PLAYLIST_BROADCAST_CHANNEL);
      channel.onmessage = (event: MessageEvent) => {
        const payload = event.data as { type?: string; config?: unknown } | null;
        if (payload?.type === 'playlist-updated') {
          const parsed = normalizePlaylistConfig(payload.config);
          if (parsed) onUpdate(parsed);
        }
      };
      cleanups.push(() => channel.close());
    } catch {
      // Ignore
    }
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key !== PLAYLIST_STORAGE_KEY || !event.newValue) return;
    try {
      const parsed = normalizePlaylistConfig(JSON.parse(event.newValue));
      if (parsed) onUpdate(parsed);
    } catch {
      // Ignore invalid JSON
    }
  };
  window.addEventListener('storage', handleStorage);
  cleanups.push(() => window.removeEventListener('storage', handleStorage));

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

export async function fetchYouTubeTrackMeta(videoId: string): Promise<YouTubeTrackMeta | null> {
  if (!YT_VIDEO_ID_RE.test(videoId)) return null;

  // 1. Try local Vite dev middleware (zero CORS, official YouTube oEmbed)
  try {
    const res = await fetch(`/api/yt-oembed?id=${encodeURIComponent(videoId)}`, { cache: 'force-cache' });
    if (res.ok) {
      const data = (await res.json()) as { title?: string; author?: string; thumbnail?: string };
      if (data.title) {
        return {
          videoId,
          title: data.title,
          author: data.author,
          thumbnail: data.thumbnail || getYouTubeThumbnail(videoId)
        };
      }
    }
  } catch {
    // Fallback below
  }

  // 2. Fallback for static deployments via CORS-enabled noembed
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const res = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`);
    if (res.ok) {
      const data = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string; error?: string };
      if (data.title && !data.error) {
        return {
          videoId,
          title: data.title,
          author: data.author_name,
          thumbnail: data.thumbnail_url || getYouTubeThumbnail(videoId)
        };
      }
    }
  } catch {
    // Ignore
  }

  return null;
}

export async function fetchYouTubePlaylistPreview(playlistId: string): Promise<YouTubePlaylistPreview | null> {
  if (!playlistId.trim()) return null;

  try {
    const res = await fetch(`/api/yt-playlist?list=${encodeURIComponent(playlistId.trim())}`, {
      cache: 'no-store'
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      playlistId?: string;
      playlistTitle?: string;
      tracks?: unknown[];
      source?: string;
    };
    if (!data.ok) return null;
    const tracks = (Array.isArray(data.tracks) ? data.tracks : [])
      .map((item, idx) => sanitizeTrack(item, idx))
      .filter((item): item is PlaylistTrack => item !== null);

    return {
      playlistId: data.playlistId || playlistId,
      playlistTitle: data.playlistTitle,
      tracks,
      source: data.source
    };
  } catch {
    return null;
  }
}

export async function checkAdminServerAvailable(): Promise<boolean> {
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean };
    return Boolean(data.ok);
  } catch {
    return false;
  }
}
