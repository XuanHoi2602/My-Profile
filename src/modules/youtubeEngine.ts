export interface YouTubeVideoData {
  video_id?: string;
  title?: string;
  author?: string;
}

interface YTPlayerInstance {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  nextVideo(): void;
  previousVideo(): void;
  playVideoAt(index: number): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getVideoData(): YouTubeVideoData;
  getPlaylist(): string[] | null;
  getPlaylistIndex(): number;
  loadVideoById(videoId: string): void;
  cueVideoById(videoId: string): void;
  loadPlaylist(options: { list: string; listType: 'playlist'; index?: number }): void;
  cuePlaylist(options: { list: string; listType: 'playlist'; index?: number }): void;
  destroy(): void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const YT_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5
} as const;

export interface YouTubeEngineCallbacks {
  onReady?: () => void;
  onStateChange?: (state: number) => void;
  onError?: (errorCode: number) => void;
}

let apiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }

  if (apiPromise) return apiPromise;

  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevCallback === 'function') {
        try {
          prevCallback();
        } catch {
          // Ignore prior callback error
        }
      }
      if (window.YT && typeof window.YT.Player === 'function') {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube IFrame API failed to initialize'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        apiPromise = null;
        reject(new Error('Failed to load YouTube IFrame API script'));
      };
      document.head.appendChild(script);
    }
  });

  return apiPromise;
}

export class YouTubeAudioEngine {
  private readonly hostEl: HTMLElement;
  private player: YTPlayerInstance | null = null;
  private ready = false;
  private initializing = false;
  private pendingActions: Array<() => void> = [];
  private callbacks: YouTubeEngineCallbacks = {};
  private volume = 0.3;

  constructor(hostEl: HTMLElement) {
    this.hostEl = hostEl;
  }

  public init(callbacks: YouTubeEngineCallbacks): void {
    this.callbacks = callbacks;
    if (this.ready || this.initializing) return;
    this.initializing = true;

    void loadYouTubeIframeApi()
      .then((YT) => {
        this.hostEl.textContent = '';
        const mountEl = document.createElement('div');
        this.hostEl.appendChild(mountEl);

        this.player = new YT.Player(mountEl, {
          width: 160,
          height: 90,
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            enablejsapi: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin
          },
          events: {
            onReady: () => {
              this.ready = true;
              this.initializing = false;
              this.applyVolume();
              const queued = this.pendingActions.splice(0, this.pendingActions.length);
              queued.forEach((fn) => fn());
              this.callbacks.onReady?.();
            },
            onStateChange: (event) => {
              this.callbacks.onStateChange?.(event.data);
            },
            onError: (event) => {
              this.callbacks.onError?.(event.data);
            }
          }
        });
      })
      .catch((error) => {
        this.initializing = false;
        console.warn('YouTube IFrame API load error:', error);
        this.callbacks.onError?.(-1);
      });
  }

  public isReady(): boolean {
    return this.ready && this.player !== null;
  }

  private runWhenReady(action: () => void): void {
    if (this.ready && this.player) {
      action();
    } else {
      this.pendingActions.push(action);
    }
  }

  private applyVolume(): void {
    if (!this.player || !this.ready) return;
    const ytVol = Math.max(0, Math.min(100, Math.round(this.volume * 100)));
    try {
      this.player.setVolume(ytVol);
      if (ytVol > 0 && this.player.isMuted()) {
        this.player.unMute();
      }
    } catch {
      // Ignore transient player state error
    }
  }

  public setVolume(normalizedVolume: number): void {
    this.volume = Math.max(0, Math.min(1, normalizedVolume));
    this.applyVolume();
  }

  public cueVideo(videoId: string): void {
    this.runWhenReady(() => {
      this.applyVolume();
      this.player?.cueVideoById(videoId);
    });
  }

  public playVideo(videoId: string): void {
    this.runWhenReady(() => {
      this.applyVolume();
      this.player?.loadVideoById(videoId);
    });
  }

  public cuePlaylist(playlistId: string, index = 0): void {
    this.runWhenReady(() => {
      this.applyVolume();
      this.player?.cuePlaylist({
        list: playlistId,
        listType: 'playlist',
        index
      });
    });
  }

  public loadPlaylist(playlistId: string, index = 0): void {
    this.runWhenReady(() => {
      this.applyVolume();
      this.player?.loadPlaylist({
        list: playlistId,
        listType: 'playlist',
        index
      });
    });
  }

  public playPlaylistIndex(index: number): void {
    this.runWhenReady(() => {
      this.applyVolume();
      this.player?.playVideoAt(index);
    });
  }

  public play(): void {
    this.runWhenReady(() => {
      this.applyVolume();
      this.player?.playVideo();
    });
  }

  public pause(): void {
    if (!this.ready || !this.player) return;
    try {
      this.player.pauseVideo();
    } catch {
      // Ignore
    }
  }

  public stop(): void {
    if (!this.ready || !this.player) return;
    try {
      this.player.stopVideo();
    } catch {
      // Ignore
    }
  }

  public next(): void {
    this.runWhenReady(() => {
      this.player?.nextVideo();
    });
  }

  public prev(): void {
    this.runWhenReady(() => {
      this.player?.previousVideo();
    });
  }

  public seekTo(seconds: number): void {
    if (!this.ready || !this.player || !Number.isFinite(seconds)) return;
    try {
      this.player.seekTo(Math.max(0, seconds), true);
    } catch {
      // Ignore
    }
  }

  public getCurrentTime(): number {
    if (!this.ready || !this.player) return 0;
    try {
      const t = this.player.getCurrentTime();
      return Number.isFinite(t) ? t : 0;
    } catch {
      return 0;
    }
  }

  public getDuration(): number {
    if (!this.ready || !this.player) return 0;
    try {
      const d = this.player.getDuration();
      return Number.isFinite(d) ? d : 0;
    } catch {
      return 0;
    }
  }

  public getVideoData(): YouTubeVideoData | null {
    if (!this.ready || !this.player) return null;
    try {
      return this.player.getVideoData() ?? null;
    } catch {
      return null;
    }
  }

  public getPlaylist(): string[] {
    if (!this.ready || !this.player) return [];
    try {
      const list = this.player.getPlaylist();
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  public getPlaylistIndex(): number {
    if (!this.ready || !this.player) return -1;
    try {
      const idx = this.player.getPlaylistIndex();
      return typeof idx === 'number' && idx >= 0 ? idx : -1;
    } catch {
      return -1;
    }
  }

  public getPlayerState(): number {
    if (!this.ready || !this.player) return YT_STATE.UNSTARTED;
    try {
      return this.player.getPlayerState();
    } catch {
      return YT_STATE.UNSTARTED;
    }
  }
}
