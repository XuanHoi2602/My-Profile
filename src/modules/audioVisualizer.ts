const BAR_COUNT = 28;

export interface VisualizerPlaybackState {
  playing: boolean;
  source: 'audio' | 'youtube';
  volume?: number;
}

export interface AudioVisualizerController {
  setPlaybackState: (state: VisualizerPlaybackState) => void;
}

function sampleSimulatedBar(barIndex: number, timeSec: number, volumeScale: number): number {
  const u = barIndex / (BAR_COUNT - 1);

  // Rhythmic musical envelopes (~121 BPM)
  const beatPhase = (timeSec * 2.02) % 1;
  const kick = Math.pow(Math.max(0, 1 - beatPhase * 3.1), 2.3);

  const snarePhase = (timeSec * 1.01 + 0.5) % 1;
  const snare = Math.pow(Math.max(0, 1 - snarePhase * 4.2), 2.1);

  const hihatPhase = (timeSec * 4.04 + 0.5) % 1;
  const hihat = Math.pow(Math.max(0, 1 - hihatPhase * 5.2), 2.0);

  const phraseEnergy = 0.74 + 0.26 * (0.5 + 0.5 * Math.sin(timeSec * 0.45 + Math.cos(timeSec * 0.17)));

  const waveA = 0.5 + 0.5 * Math.sin(timeSec * 6.4 + barIndex * 0.52);
  const waveB = 0.5 + 0.5 * Math.sin(timeSec * 9.7 - barIndex * 0.78 + 1.3);
  const waveC = 0.5 + 0.5 * Math.cos(timeSec * 3.8 + barIndex * 0.34);

  let level = 0;

  if (u < 0.26) {
    const bassWeight = 1 - u / 0.32;
    level = (0.28 + 0.52 * kick + 0.22 * waveA) * (0.78 + 0.28 * bassWeight);
  } else if (u < 0.7) {
    const midCenter = 1 - Math.abs(u - 0.46) * 1.65;
    level = (0.22 + 0.34 * waveA + 0.24 * waveB + 0.16 * waveC + 0.24 * snare) * (0.7 + 0.32 * midCenter);
  } else {
    const rolloff = Math.max(0.28, 1 - ((u - 0.7) / 0.3) * 0.62);
    level = (0.14 + 0.34 * waveB + 0.22 * waveC + 0.36 * hihat) * rolloff;
  }

  return Math.max(0.04, Math.min(0.98, level * phraseEnergy * volumeScale));
}

export function initAudioVisualizer(
  audio: HTMLAudioElement | null,
  canvas: HTMLCanvasElement | null,
  statusEl: HTMLElement | null,
  dotEl: HTMLElement | null
): AudioVisualizerController {
  const noopController: AudioVisualizerController = {
    setPlaybackState: () => {}
  };

  if (!audio || !canvas) return noopController;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return noopController;

  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let dataArray: Uint8Array<ArrayBuffer> | null = null;
  let isConnected = false;

  const smoothed = new Float32Array(BAR_COUNT);
  const peaks = new Float32Array(BAR_COUNT);
  const barGradients: CanvasGradient[] = [];
  const peakColors: string[] = [];

  for (let i = 0; i < BAR_COUNT; i++) {
    const hue = 165 + (i / BAR_COUNT) * 145;
    peakColors.push(`hsla(${(hue + 30) % 360}, 100%, 82%, 0.9)`);
  }

  let width = 300;
  let height = 92;
  let rafId = 0;
  let isInViewport = true;

  let playbackState: VisualizerPlaybackState = {
    playing: false,
    source: 'youtube',
    volume: 0.3
  };

  const rebuildGradients = () => {
    barGradients.length = 0;
    for (let i = 0; i < BAR_COUNT; i++) {
      const hue = 165 + (i / BAR_COUNT) * 145;
      const grad = ctx.createLinearGradient(0, height, 0, 4);
      grad.addColorStop(0, `hsla(${hue}, 85%, 45%, 0.85)`);
      grad.addColorStop(1, `hsla(${(hue + 25) % 360}, 100%, 72%, 0.95)`);
      barGradients.push(grad);
    }
  };

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rebuildGradients();
  };

  resize();
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
  } else {
    window.addEventListener('resize', resize, { passive: true });
  }

  const setupAudioGraph = () => {
    if (isConnected) {
      if (audioCtx && audioCtx.state === 'suspended') {
        void audioCtx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      audioCtx = new AudioCtx();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;

      const source = audioCtx.createMediaElementSource(audio);
      source.connect(analyser);
      analyser.connect(audioCtx.destination);

      dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      isConnected = true;
    } catch {
      isConnected = false;
    }
  };

  const setStatus = (playing: boolean) => {
    if (statusEl) {
      statusEl.textContent = playing ? 'LIVE' : 'STANDBY';
    }
    dotEl?.classList.toggle('is-live', playing);
  };

  const drawBars = (playing: boolean, timeMs: number) => {
    ctx.clearRect(0, 0, width, height);

    const gap = 4;
    const barW = Math.max(2, (width - gap * (BAR_COUNT - 1)) / BAR_COUNT);
    const maxBarH = height - 8;
    let maxActive = 0;

    let hasRealAudioSignal = false;
    if (playing && playbackState.source === 'audio' && analyser && dataArray) {
      analyser.getByteFrequencyData(dataArray);
      for (let k = 0; k < dataArray.length; k++) {
        if (dataArray[k] > 2) {
          hasRealAudioSignal = true;
          break;
        }
      }
    }

    const vol = playbackState.volume ?? 0.3;
    const volumeScale = vol <= 0.01 ? 0.1 : 0.5 + 0.5 * Math.sqrt(vol);
    const timeSec = timeMs / 1000;

    for (let i = 0; i < BAR_COUNT; i++) {
      let target = 0;
      if (playing) {
        if (hasRealAudioSignal && dataArray) {
          const binIndex = Math.min(
            dataArray.length - 1,
            Math.floor((i / BAR_COUNT) * (dataArray.length * 0.75))
          );
          target = dataArray[binIndex] / 255;
        } else {
          target = sampleSimulatedBar(i, timeSec, volumeScale);
        }
      }

      smoothed[i] = smoothed[i] + (target - smoothed[i]) * (playing ? 0.32 : 0.14);
      if (smoothed[i] > peaks[i]) {
        peaks[i] = smoothed[i];
      } else {
        peaks[i] = Math.max(0, peaks[i] - 0.015);
      }

      if (smoothed[i] > maxActive) maxActive = smoothed[i];
      if (peaks[i] > maxActive) maxActive = peaks[i];

      const barH = Math.max(3, smoothed[i] * maxBarH);
      const x = i * (barW + gap);
      const y = height - barH;

      // Dùng gradient đã cache sẵn thay vì cấp phát mới 28 lần mỗi frame
      ctx.fillStyle = barGradients[i] ?? '#5eead4';
      ctx.fillRect(x, y, barW, barH);

      if (peaks[i] > 0.03) {
        const peakY = height - peaks[i] * maxBarH - 3;
        ctx.fillStyle = peakColors[i];
        ctx.fillRect(x, Math.max(0, peakY), barW, 2);
      }
    }

    return maxActive;
  };

  const loop = (timeMs: number) => {
    rafId = 0;
    if (document.hidden || !isInViewport) return;

    const playing =
      playbackState.source === 'youtube'
        ? playbackState.playing
        : playbackState.playing && !audio.paused && !audio.ended;

    const maxActive = drawBars(playing, timeMs);

    if (playing || maxActive > 0.01) {
      rafId = window.requestAnimationFrame(loop);
    }
  };

  const startLoop = () => {
    if (!rafId && !document.hidden && isInViewport) {
      rafId = window.requestAnimationFrame(loop);
    }
  };

  const stopLoop = () => {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  // Tự động dừng render sóng nhạc khi người dùng đang xem phần khác (Profile / About / Connect)
  if (typeof IntersectionObserver !== 'undefined') {
    const visObserver = new IntersectionObserver(
      (entries) => {
        isInViewport = entries[0]?.isIntersecting ?? true;
        if (isInViewport) {
          startLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.05 }
    );
    visObserver.observe(canvas);
  }

  const setPlaybackState = (next: VisualizerPlaybackState) => {
    playbackState = {
      playing: next.playing,
      source: next.source,
      volume: next.volume ?? playbackState.volume
    };

    if (playbackState.playing && playbackState.source === 'audio') {
      setupAudioGraph();
    }

    setStatus(playbackState.playing);
    startLoop();
  };

  audio.addEventListener('play', () => {
    setupAudioGraph();
    setPlaybackState({ playing: true, source: 'audio', volume: audio.volume });
  });

  audio.addEventListener('pause', () => {
    if (playbackState.source === 'audio') {
      setPlaybackState({ playing: false, source: 'audio', volume: audio.volume });
    }
  });

  audio.addEventListener('ended', () => {
    if (playbackState.source === 'audio') {
      setPlaybackState({ playing: false, source: 'audio', volume: audio.volume });
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopLoop();
    } else if (playbackState.playing) {
      startLoop();
    }
  });

  setStatus(false);
  drawBars(false, performance.now());

  return { setPlaybackState };
}
