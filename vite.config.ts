import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLAYLIST_FILE_PATH = path.resolve(__dirname, 'public', 'playlist-config.json');

interface ParsedYtTrack {
  id: string;
  type: 'youtube';
  videoId: string;
  url: string;
  title: string;
  author?: string;
  thumbnail: string;
}

interface ServerLyricLine {
  time: number;
  endTime?: number;
  text: string;
}

interface LyricsApiPayload {
  ok: true;
  found: boolean;
  synced: boolean;
  source: string;
  trackName?: string;
  artistName?: string;
  lines: ServerLyricLine[];
}

const lyricsCache = new Map<string, LyricsApiPayload>();

const VI_DIACRITIC_RE =
  /[ăâđêôơưĂÂĐÊÔƠƯàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵÀÁẢÃẠẰẮẲẴẶẦẤẨẪẬÈÉẺẼẸỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌỒỐỔỖỘỜỚỞỠỢÙÚỦŨỤỪỨỬỮỰỲÝỶỸỴ]/g;

function hasVietnameseText(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return false;
  const viChars = text.match(VI_DIACRITIC_RE) ?? [];
  return viChars.length / letters.length >= 0.04;
}

function decodeHtmlXmlEntities(str: string): string {
  return str
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function cleanSongTitleForSearch(rawTitle: string): string[] {
  const base = rawTitle
    .replace(/\[[^\]]*(official|mv|m\/v|lyric|audio|video|visualizer|vietsub|engsub|4k|hd|full|live|prod)[^\]]*\]/gi, ' ')
    .replace(/\([^)]*(official|mv|m\/v|lyric|audio|video|visualizer|vietsub|engsub|4k|hd|full|live|prod)[^)]*\)/gi, ' ')
    .replace(/\b(official\s+(music\s+video|video|audio|lyric\s+video|visualizer)|music\s+video|lyric\s+video|vietsub|engsub|m\/v|4k|hd)\b/gi, ' ')
    .replace(/\((?:ft\.?|feat\.?)[^)]*\)/gi, ' ')
    .replace(/\b(?:ft\.?|feat\.?)\s+[^-|/•]+/gi, ' ')
    .replace(/[【】「」『』《》★☆♪♫🔥✨❤️💔]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const queries: string[] = [];
  const pushUnique = (q: string) => {
    const cleaned = q.replace(/^[\s\-|/•–—:]+|[\s\-|/•–—:]+$/g, '').replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 2 && !queries.some((existing) => existing.toLowerCase() === cleaned.toLowerCase())) {
      queries.push(cleaned);
    }
  };

  pushUnique(base.replace(/[|/•–—]/g, ' '));

  const segments = base
    .split(/\s*[|/•–—]\s*|\s+-\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  if (segments.length >= 2) {
    pushUnique(`${segments[0]} ${segments[1]}`);
    pushUnique(`${segments[1]} ${segments[0]}`);
    pushUnique(segments[1]);
    pushUnique(segments[0]);
  }

  return queries.slice(0, 4);
}

function parseLrcLyrics(lrc: string): ServerLyricLine[] {
  const lines: ServerLyricLine[] = [];
  const rows = lrc.split(/\r?\n/);

  for (const row of rows) {
    const timestamps = [...row.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    if (timestamps.length === 0) continue;

    const text = row.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim();
    if (!text) continue;

    for (const match of timestamps) {
      const min = Number(match[1]);
      const sec = Number(match[2]);
      const fracRaw = match[3] ?? '0';
      const frac = fracRaw.length === 3 ? Number(fracRaw) / 1000 : Number(fracRaw) / Math.pow(10, fracRaw.length);
      const time = min * 60 + sec + (Number.isFinite(frac) ? frac : 0);
      if (Number.isFinite(time)) {
        lines.push({ time, text });
      }
    }
  }

  lines.sort((a, b) => a.time - b.time);
  return lines;
}

function parsePlainLyrics(plain: string, durationSec: number): ServerLyricLine[] {
  const rows = plain
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (rows.length === 0) return [];

  const totalDur = durationSec > 20 ? durationSec : rows.length * 3.5;
  const startOffset = Math.min(8, totalDur * 0.05);
  const usableDur = Math.max(10, totalDur - startOffset - 5);
  const step = usableDur / rows.length;

  return rows.map((text, idx) => ({
    time: Number((startOffset + idx * step).toFixed(2)),
    text
  }));
}

interface YtJson3Event {
  tStartMs?: number;
  dDurationMs?: number;
  segs?: Array<{ utf8?: string }>;
}

function parseYtJson3Captions(payload: { events?: YtJson3Event[] }): ServerLyricLine[] {
  const events = Array.isArray(payload.events) ? payload.events : [];
  const lines: ServerLyricLine[] = [];

  for (const ev of events) {
    if (typeof ev.tStartMs !== 'number' || !Array.isArray(ev.segs)) continue;
    const text = ev.segs
      .map((s) => s.utf8 ?? '')
      .join('')
      .replace(/\r?\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text || text === '♪' || text === '♫') continue;
    const startSec = Number((ev.tStartMs / 1000).toFixed(3));
    const endSec =
      typeof ev.dDurationMs === 'number' && ev.dDurationMs > 0
        ? Number(((ev.tStartMs + ev.dDurationMs) / 1000).toFixed(3))
        : undefined;
    lines.push({
      time: startSec,
      ...(endSec ? { endTime: endSec } : {}),
      text
    });
  }

  return lines;
}

function parseYtXmlCaptions(xml: string): ServerLyricLine[] {
  const lines: ServerLyricLine[] = [];

  // Format 1: timedtext format="3" (<p t="ms" d="ms">...</p>)
  const pRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
  let match: RegExpExecArray | null;
  while ((match = pRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const tMatch = attrs.match(/\bt="(\d+)"/);
    if (!tMatch) continue;
    const dMatch = attrs.match(/\bd="(\d+)"/);

    const text = decodeHtmlXmlEntities(match[2].replace(/<[^>]+>/g, ''))
      .replace(/\r?\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text || text === '♪' || text === '♫') continue;

    const startMs = Number(tMatch[1]);
    const durMs = dMatch ? Number(dMatch[1]) : 0;
    const startSec = Number((startMs / 1000).toFixed(3));
    const endSec = durMs > 0 ? Number(((startMs + durMs) / 1000).toFixed(3)) : undefined;

    lines.push({
      time: startSec,
      ...(endSec ? { endTime: endSec } : {}),
      text
    });
  }

  if (lines.length > 0) {
    lines.sort((a, b) => a.time - b.time);
    return lines;
  }

  // Format 2: legacy timedtext XML (<text start="sec" dur="sec">...</text>)
  const textRegex = /<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  while ((match = textRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const startMatch = attrs.match(/\bstart="([\d.]+)"/);
    if (!startMatch) continue;
    const durMatch = attrs.match(/\bdur="([\d.]+)"/);

    const text = decodeHtmlXmlEntities(match[2].replace(/<[^>]+>/g, ''))
      .replace(/\r?\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text || text === '♪' || text === '♫') continue;

    const startSec = Number(Number(startMatch[1]).toFixed(3));
    const durSec = durMatch ? Number(durMatch[1]) : 0;
    const endSec = durSec > 0 ? Number((startSec + durSec).toFixed(3)) : undefined;

    lines.push({
      time: startSec,
      ...(endSec ? { endTime: endSec } : {}),
      text
    });
  }

  lines.sort((a, b) => a.time - b.time);
  return lines;
}

function parseYtSubtitleResponse(body: string): ServerLyricLine[] {
  const trimmed = body.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('{')) {
    try {
      return parseYtJson3Captions(JSON.parse(trimmed) as { events?: YtJson3Event[] });
    } catch {
      return [];
    }
  }
  if (trimmed.startsWith('<')) {
    return parseYtXmlCaptions(trimmed);
  }
  return [];
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 5500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

interface YtCaptionTrackInfo {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
}

async function fetchYouTubeCaptions(videoId: string): Promise<{
  videoDurationSec?: number;
  manualVi?: ServerLyricLine[];
  manualOther?: { lines: ServerLyricLine[]; lang: string };
  auto?: { lines: ServerLyricLine[]; lang: string };
}> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return {};

  try {
    const innerRes = await fetchWithTimeout(
      'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'ANDROID',
              clientVersion: '20.10.38',
              hl: 'vi',
              gl: 'VN'
            }
          },
          videoId
        })
      },
      5500
    );
    if (!innerRes.ok) return {};

    const playerResp = (await innerRes.json()) as Record<string, unknown>;
    const videoDetails = playerResp.videoDetails as Record<string, unknown> | undefined;
    const videoDurationSec =
      typeof videoDetails?.lengthSeconds === 'string' || typeof videoDetails?.lengthSeconds === 'number'
        ? Number(videoDetails.lengthSeconds)
        : undefined;

    const captions = playerResp.captions as Record<string, unknown> | undefined;
    const renderer = captions?.playerCaptionsTracklistRenderer as Record<string, unknown> | undefined;
    const tracks = Array.isArray(renderer?.captionTracks)
      ? (renderer.captionTracks as YtCaptionTrackInfo[])
      : [];

    if (tracks.length === 0) return { videoDurationSec };

    const manualTracks = tracks.filter((t) => t.baseUrl && t.kind !== 'asr');
    const viTrack = manualTracks.find((t) => (t.languageCode ?? '').toLowerCase().startsWith('vi'));
    if (viTrack?.baseUrl) {
      const capRes = await fetchWithTimeout(viTrack.baseUrl, {}, 4500);
      if (capRes.ok) {
        const parsed = parseYtSubtitleResponse(await capRes.text());
        if (parsed.length >= 4) {
          return { videoDurationSec, manualVi: parsed };
        }
      }
    }

    const otherManual =
      manualTracks.find((t) => (t.languageCode ?? '').toLowerCase().startsWith('en')) ?? manualTracks[0];
    if (otherManual?.baseUrl) {
      const capRes = await fetchWithTimeout(otherManual.baseUrl, {}, 4500);
      if (capRes.ok) {
        const parsed = parseYtSubtitleResponse(await capRes.text());
        if (parsed.length >= 4) {
          return {
            videoDurationSec,
            manualOther: { lines: parsed, lang: otherManual.languageCode ?? 'auto' }
          };
        }
      }
    }

    const asrTracks = tracks.filter((t) => t.baseUrl && t.kind === 'asr');
    const asrPick =
      asrTracks.find((t) => (t.languageCode ?? '').toLowerCase().startsWith('vi')) ??
      asrTracks.find((t) => (t.languageCode ?? '').toLowerCase().startsWith('en')) ??
      asrTracks[0];
    if (asrPick?.baseUrl) {
      const capRes = await fetchWithTimeout(asrPick.baseUrl, {}, 4500);
      if (capRes.ok) {
        const parsed = parseYtSubtitleResponse(await capRes.text());
        if (parsed.length >= 4) {
          return {
            videoDurationSec,
            auto: { lines: parsed, lang: asrPick.languageCode ?? 'auto' }
          };
        }
      }
    }

    return { videoDurationSec };
  } catch {
    // Ignore YouTube caption fetch failures
    return {};
  }
}

interface LrclibItem {
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

async function fetchLrclibLyrics(
  queries: string[],
  targetDurationSec: number
): Promise<{
  synced: boolean;
  durationSec: number;
  lines: ServerLyricLine[];
  trackName?: string;
  artistName?: string;
} | null> {
  for (const query of queries) {
    try {
      const res = await fetchWithTimeout(
        `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`,
        {
          headers: {
            'User-Agent': 'ShanksystemProfile/2.0 (https://localhost)'
          }
        },
        5000
      );
      if (!res.ok) continue;

      const list = (await res.json()) as unknown;
      if (!Array.isArray(list) || list.length === 0) continue;

      const items = list as LrclibItem[];
      const withSynced = items.filter((item) => typeof item.syncedLyrics === 'string' && item.syncedLyrics.trim());

      const pickClosest = (pool: LrclibItem[]): LrclibItem => {
        if (targetDurationSec <= 0 || pool.length === 1) return pool[0];
        return [...pool].sort((a, b) => {
          const diffA = typeof a.duration === 'number' ? Math.abs(a.duration - targetDurationSec) : 9999;
          const diffB = typeof b.duration === 'number' ? Math.abs(b.duration - targetDurationSec) : 9999;
          return diffA - diffB;
        })[0];
      };

      if (withSynced.length > 0) {
        const best = pickClosest(withSynced);
        const parsed = parseLrcLyrics(best.syncedLyrics ?? '');
        if (parsed.length >= 3) {
          return {
            synced: true,
            durationSec: typeof best.duration === 'number' ? best.duration : 0,
            lines: parsed,
            trackName: best.trackName,
            artistName: best.artistName
          };
        }
      }

      const withPlain = items.filter((item) => typeof item.plainLyrics === 'string' && item.plainLyrics.trim());
      if (withPlain.length > 0) {
        const best = pickClosest(withPlain);
        const parsed = parsePlainLyrics(best.plainLyrics ?? '', targetDurationSec || best.duration || 0);
        if (parsed.length >= 3) {
          return {
            synced: false,
            durationSec: typeof best.duration === 'number' ? best.duration : 0,
            lines: parsed,
            trackName: best.trackName,
            artistName: best.artistName
          };
        }
      }
    } catch {
      // Try next query
    }
  }

  return null;
}

function shiftLyricsByOffset(lines: ServerLyricLine[], offsetSec: number): ServerLyricLine[] {
  if (Math.abs(offsetSec) < 0.25) return lines;
  return lines.map((line) => ({
    ...line,
    time: Number(Math.max(0, line.time + offsetSec).toFixed(3)),
    ...(line.endTime !== undefined ? { endTime: Number(Math.max(0, line.endTime + offsetSec).toFixed(3)) } : {})
  }));
}

async function resolveSubtitlesForTrack(params: {
  title: string;
  author: string;
  videoId: string;
  duration: number;
}): Promise<LyricsApiPayload> {
  const cacheKey = `${params.videoId}|${params.title.toLowerCase()}`;
  const cached = lyricsCache.get(cacheKey);
  if (cached) return cached;

  const queries = cleanSongTitleForSearch(
    params.author && !params.title.toLowerCase().includes(params.author.toLowerCase())
      ? `${params.title} ${params.author}`
      : params.title
  );

  // Run YouTube captions check and LRCLIB search in parallel for low latency
  const [ytCaptions, lrclibResult] = await Promise.all([
    params.videoId ? fetchYouTubeCaptions(params.videoId) : Promise.resolve({}),
    queries.length > 0 ? fetchLrclibLyrics(queries, params.duration) : Promise.resolve(null)
  ]);

  const effectiveVideoDur = ytCaptions.videoDurationSec || params.duration || 0;

  let result: LyricsApiPayload = {
    ok: true,
    found: false,
    synced: false,
    source: 'none',
    lines: []
  };

  // Priority 1: Official YouTube manual Vietnamese subtitles (exact millisecond sync to the MV!)
  if (ytCaptions.manualVi && ytCaptions.manualVi.length >= 4) {
    result = {
      ok: true,
      found: true,
      synced: true,
      source: 'youtube-cc',
      lines: ytCaptions.manualVi
    };
  }
  // Priority 2: If video has manual non-Vietnamese subtitles (e.g., English subs on a Vietnamese song or English song)
  else if (ytCaptions.manualOther && ytCaptions.manualOther.lines.length >= 4) {
    const lrcIsVietnamese =
      Boolean(lrclibResult?.synced) &&
      hasVietnameseText((lrclibResult?.lines ?? []).map((l) => l.text).join(' '));

    // If this is a Vietnamese song whose YouTube CC is only an English translation,
    // use LRCLIB's Vietnamese lyrics auto-aligned to YouTube's exact first vocal timestamp!
    if (lrcIsVietnamese && lrclibResult) {
      const ytStart = ytCaptions.manualOther.lines[0].time;
      const lrcStart = lrclibResult.lines[0].time;
      const startDelta = ytStart - lrcStart;
      const alignedLines =
        Math.abs(startDelta) >= 1.2 && Math.abs(startDelta) <= 45
          ? shiftLyricsByOffset(lrclibResult.lines, startDelta)
          : lrclibResult.lines;

      result = {
        ok: true,
        found: true,
        synced: true,
        source: 'lrclib',
        trackName: lrclibResult.trackName,
        artistName: lrclibResult.artistName,
        lines: alignedLines
      };
    } else {
      // Otherwise (e.g. English/Japanese/Korean track), YouTube manual subtitles have exact MV sync!
      result = {
        ok: true,
        found: true,
        synced: true,
        source: 'youtube-cc',
        lines: ytCaptions.manualOther.lines
      };
    }
  }
  // Priority 3: Synced LRCLIB lyrics (auto-aligned to YouTube ASR start time if MV has an intro)
  else if (lrclibResult && lrclibResult.synced) {
    let lines = lrclibResult.lines;
    if (
      ytCaptions.auto &&
      ytCaptions.auto.lines.length >= 4 &&
      effectiveVideoDur > 0 &&
      lrclibResult.durationSec > 0 &&
      effectiveVideoDur - lrclibResult.durationSec > 3
    ) {
      const asrStart = ytCaptions.auto.lines[0].time;
      const lrcStart = lrclibResult.lines[0].time;
      const delta = asrStart - lrcStart;
      const durDiff = effectiveVideoDur - lrclibResult.durationSec;
      if (delta > 1.5 && delta <= durDiff + 5) {
        lines = shiftLyricsByOffset(lrclibResult.lines, delta);
      }
    }

    result = {
      ok: true,
      found: true,
      synced: true,
      source: 'lrclib',
      trackName: lrclibResult.trackName,
      artistName: lrclibResult.artistName,
      lines
    };
  }
  // Priority 4: YouTube auto-generated captions (synced to video)
  else if (ytCaptions.auto && ytCaptions.auto.lines.length >= 4) {
    result = {
      ok: true,
      found: true,
      synced: true,
      source: 'youtube-auto',
      lines: ytCaptions.auto.lines
    };
  }
  // Priority 5: Plain lyrics fallback from LRCLIB
  else if (lrclibResult && lrclibResult.lines.length >= 3) {
    result = {
      ok: true,
      found: true,
      synced: false,
      source: 'lrclib-plain',
      trackName: lrclibResult.trackName,
      artistName: lrclibResult.artistName,
      lines: lrclibResult.lines
    };
  }

  if (lyricsCache.size > 120) {
    const firstKey = lyricsCache.keys().next().value;
    if (firstKey) lyricsCache.delete(firstKey);
  }
  lyricsCache.set(cacheKey, result);
  return result;
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function readRequestBody(req: IncomingMessage, maxBytes = 512 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

function extractTextFromYtField(field: unknown): string {
  if (!field || typeof field !== 'object') return '';
  const obj = field as Record<string, unknown>;
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((run) => (run && typeof run === 'object' && typeof (run as Record<string, unknown>).text === 'string'
        ? (run as Record<string, unknown>).text
        : ''))
      .join('');
  }
  return '';
}

function extractJsonObjectAfterMarker(html: string, marker: string): string | null {
  const markerIdx = html.indexOf(marker);
  if (markerIdx === -1) return null;

  const startIdx = html.indexOf('{', markerIdx + marker.length);
  if (startIdx === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return html.slice(startIdx, i + 1);
      }
    }
  }

  return null;
}

function collectPlaylistRenderers(node: unknown, out: ParsedYtTrack[], seen: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectPlaylistRenderers(item, out, seen);
    }
    return;
  }

  const obj = node as Record<string, unknown>;
  const renderer = (obj.playlistVideoRenderer ?? obj.playlistPanelVideoRenderer) as
    | Record<string, unknown>
    | undefined;

  if (renderer && typeof renderer.videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(renderer.videoId)) {
    const videoId = renderer.videoId;
    if (!seen.has(videoId)) {
      seen.add(videoId);
      const title = extractTextFromYtField(renderer.title).trim();
      const author = extractTextFromYtField(renderer.shortBylineText ?? renderer.longBylineText).trim();
      if (title && title !== '[Deleted video]' && title !== '[Private video]') {
        out.push({
          id: `yt-${videoId}`,
          type: 'youtube',
          videoId,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          title,
          author: author || undefined,
          thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`
        });
      }
    }
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      collectPlaylistRenderers(val, out, seen);
    }
  }
}

async function fetchYouTubePlaylistFromPage(
  playlistId: string
): Promise<{ playlistTitle?: string; tracks: ParsedYtTrack[] } | null> {
  const res = await fetch(`https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7'
    }
  });
  if (!res.ok) return null;

  const html = await res.text();
  const rawJson =
    extractJsonObjectAfterMarker(html, 'var ytInitialData =') ??
    extractJsonObjectAfterMarker(html, 'window["ytInitialData"] =') ??
    extractJsonObjectAfterMarker(html, 'ytInitialData =');

  if (!rawJson) return null;

  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  const tracks: ParsedYtTrack[] = [];
  const seen = new Set<string>();
  collectPlaylistRenderers(parsed, tracks, seen);

  let playlistTitle: string | undefined;
  const meta = parsed.metadata as Record<string, unknown> | undefined;
  const playlistMeta = meta?.playlistMetadataRenderer as Record<string, unknown> | undefined;
  if (typeof playlistMeta?.title === 'string' && playlistMeta.title.trim()) {
    playlistTitle = playlistMeta.title.trim();
  }

  if (tracks.length === 0) return null;
  return { playlistTitle, tracks };
}

async function fetchYouTubePlaylistFromRss(
  playlistId: string
): Promise<{ playlistTitle?: string; tracks: ParsedYtTrack[] } | null> {
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`);
  if (!res.ok) return null;

  const xml = await res.text();
  const feedTitleMatch = xml.match(/<feed[\s\S]*?<title>([\s\S]*?)<\/title>/);
  const playlistTitle = feedTitleMatch ? decodeXmlEntities(feedTitleMatch[1].trim()) : undefined;

  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  const tracks: ParsedYtTrack[] = [];

  for (const entry of entries) {
    const idMatch = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
    const authorMatch = entry.match(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>/);

    const videoId = idMatch?.[1]?.trim();
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) continue;

    const title = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : `YouTube Track (${videoId})`;
    const author = authorMatch ? decodeXmlEntities(authorMatch[1].trim()) : undefined;

    tracks.push({
      id: `yt-${videoId}`,
      type: 'youtube',
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      title,
      author,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`
    });
  }

  if (tracks.length === 0) return null;
  return { playlistTitle, tracks };
}

function playlistAdminApiPlugin(): Plugin {
  const registerMiddleware = (middlewares: { use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void }) => {
    middlewares.use((req, res, next) => {
      const rawUrl = req.url ?? '/';
      const parsedUrl = new URL(rawUrl, 'http://localhost');
      const pathname = parsedUrl.pathname;

      // Redirect /shanksystem -> /shanksystem/ so relative assets (../) match static hosts like GitHub Pages
      if (pathname === '/shanksystem') {
        res.statusCode = 302;
        res.setHeader('Location', `/shanksystem/${parsedUrl.search}`);
        res.end();
        return;
      }

      if (pathname === '/api/health' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, writable: true });
        return;
      }

      if (pathname === '/api/playlist' && req.method === 'GET') {
        void (async () => {
          try {
            const content = await fs.readFile(PLAYLIST_FILE_PATH, 'utf8');
            const json = JSON.parse(content) as unknown;
            sendJson(res, 200, json);
          } catch {
            sendJson(res, 404, { ok: false, error: 'playlist-config.json not found' });
          }
        })();
        return;
      }

      if (pathname === '/api/playlist' && req.method === 'POST') {
        void (async () => {
          try {
            const rawBody = await readRequestBody(req);
            const parsed = JSON.parse(rawBody) as Record<string, unknown>;
            if (!parsed || typeof parsed !== 'object') {
              sendJson(res, 400, { ok: false, error: 'Invalid playlist payload' });
              return;
            }

            await fs.mkdir(path.dirname(PLAYLIST_FILE_PATH), { recursive: true });
            await fs.writeFile(PLAYLIST_FILE_PATH, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
            sendJson(res, 200, { ok: true, savedPath: 'public/playlist-config.json' });
          } catch (error) {
            sendJson(res, 500, {
              ok: false,
              error: error instanceof Error ? error.message : 'Failed to save playlist config'
            });
          }
        })();
        return;
      }

      if (pathname === '/api/yt-oembed' && req.method === 'GET') {
        void (async () => {
          try {
            const videoId = parsedUrl.searchParams.get('id')?.trim() ?? '';
            if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
              sendJson(res, 400, { ok: false, error: 'Invalid YouTube video ID' });
              return;
            }

            const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
            const ytRes = await fetch(
              `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`
            );
            if (!ytRes.ok) {
              sendJson(res, ytRes.status, { ok: false, error: 'YouTube oEmbed failed' });
              return;
            }

            const data = (await ytRes.json()) as {
              title?: string;
              author_name?: string;
              thumbnail_url?: string;
            };
            sendJson(res, 200, {
              ok: true,
              videoId,
              title: data.title ?? '',
              author: data.author_name ?? '',
              thumbnail: data.thumbnail_url ?? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`
            });
          } catch (error) {
            sendJson(res, 500, {
              ok: false,
              error: error instanceof Error ? error.message : 'Failed to fetch YouTube metadata'
            });
          }
        })();
        return;
      }

      if (pathname === '/api/lyrics' && req.method === 'GET') {
        void (async () => {
          try {
            const title = parsedUrl.searchParams.get('title')?.trim() ?? '';
            const author = parsedUrl.searchParams.get('author')?.trim() ?? '';
            const videoId = parsedUrl.searchParams.get('videoId')?.trim() ?? '';
            const duration = Number(parsedUrl.searchParams.get('duration') ?? '0') || 0;

            if (!title && !videoId) {
              sendJson(res, 400, { ok: false, error: 'Missing title or videoId' });
              return;
            }

            const payload = await resolveSubtitlesForTrack({ title, author, videoId, duration });
            sendJson(res, 200, payload);
          } catch (error) {
            sendJson(res, 500, {
              ok: false,
              error: error instanceof Error ? error.message : 'Failed to resolve lyrics'
            });
          }
        })();
        return;
      }

      if (pathname === '/api/yt-playlist' && req.method === 'GET') {
        void (async () => {
          try {
            const listId = parsedUrl.searchParams.get('list')?.trim() ?? '';
            if (!/^[a-zA-Z0-9_-]{10,}$/.test(listId)) {
              sendJson(res, 400, { ok: false, error: 'Invalid YouTube playlist ID' });
              return;
            }

            let result: { playlistTitle?: string; tracks: ParsedYtTrack[] } | null = null;
            let source = 'page';

            try {
              result = await fetchYouTubePlaylistFromPage(listId);
            } catch {
              result = null;
            }

            if (!result || result.tracks.length === 0) {
              source = 'rss';
              try {
                result = await fetchYouTubePlaylistFromRss(listId);
              } catch {
                result = null;
              }
            }

            if (!result) {
              sendJson(res, 200, {
                ok: true,
                playlistId: listId,
                playlistTitle: '',
                tracks: [],
                source: 'iframe-only'
              });
              return;
            }

            sendJson(res, 200, {
              ok: true,
              playlistId: listId,
              playlistTitle: result.playlistTitle ?? '',
              tracks: result.tracks,
              source
            });
          } catch (error) {
            sendJson(res, 500, {
              ok: false,
              error: error instanceof Error ? error.message : 'Failed to load YouTube playlist'
            });
          }
        })();
        return;
      }

      next();
    });
  };

  return {
    name: 'shanksystem-playlist-admin-api',
    configureServer(server) {
      registerMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      registerMiddleware(server.middlewares);
    }
  };
}

export default defineConfig({
  base: './',
  plugins: [playlistAdminApiPlugin()],
  server: {
    watch: {
      ignored: ['**/public/playlist-config.json']
    }
  },
  build: {
    target: 'es2022',
    cssMinify: true,
    minify: 'esbuild',
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        shanksystem: path.resolve(__dirname, 'shanksystem', 'index.html')
      },
      output: {
        manualChunks: undefined
      }
    }
  }
});
