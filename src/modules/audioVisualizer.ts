const BAR_COUNT = 28;

export function initAudioVisualizer(
  audio: HTMLAudioElement | null,
  canvas: HTMLCanvasElement | null,
  statusEl: HTMLElement | null,
  dotEl: HTMLElement | null
): void {
  if (!audio || !canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let dataArray: Uint8Array<ArrayBuffer> | null = null;
  let isConnected = false;

  const smoothed = new Float32Array(BAR_COUNT);
  const peaks = new Float32Array(BAR_COUNT);
  let width = 300;
  let height = 84;
  let rafId = 0;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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

    audioCtx = new AudioCtx();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.78;

    const source = audioCtx.createMediaElementSource(audio);
    source.connect(analyser);
    analyser.connect(audioCtx.destination);

    dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    isConnected = true;
  };

  const setStatus = (playing: boolean) => {
    if (statusEl) statusEl.textContent = playing ? 'LIVE' : 'STANDBY';
    dotEl?.classList.toggle('is-live', playing);
  };

  const drawBars = (playing: boolean) => {
    ctx.clearRect(0, 0, width, height);

    const gap = 4;
    const barW = Math.max(2, (width - gap * (BAR_COUNT - 1)) / BAR_COUNT);
    const maxBarH = height - 8;
    let maxActive = 0;

    if (playing && analyser && dataArray) {
      analyser.getByteFrequencyData(dataArray);
    }

    for (let i = 0; i < BAR_COUNT; i++) {
      let target = 0;
      if (playing && dataArray) {
        // Bỏ các dải tần quá cao thường ít năng lượng để sóng cân đối hơn
        const binIndex = Math.min(dataArray.length - 1, Math.floor((i / BAR_COUNT) * (dataArray.length * 0.75)));
        target = dataArray[binIndex] / 255;
      }

      smoothed[i] = smoothed[i] + (target - smoothed[i]) * (playing ? 0.35 : 0.14);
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

      // Dải màu neon xanh ngọc -> xanh dương -> tím hồng
      const hue = 165 + (i / BAR_COUNT) * 145;
      const grad = ctx.createLinearGradient(x, height, x, y);
      grad.addColorStop(0, `hsla(${hue}, 85%, 45%, 0.85)`);
      grad.addColorStop(1, `hsla(${(hue + 25) % 360}, 100%, 72%, 0.95)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, [3, 3, 1, 1]);
      ctx.fill();

      // Đỉnh sáng (peak cap) rơi chậm tạo cảm giác chuyên nghiệp
      if (peaks[i] > 0.03) {
        const peakY = height - peaks[i] * maxBarH - 3;
        ctx.fillStyle = `hsla(${(hue + 30) % 360}, 100%, 82%, 0.9)`;
        ctx.fillRect(x, Math.max(0, peakY), barW, 2);
      }
    }

    return maxActive;
  };

  const loop = () => {
    rafId = 0;
    if (document.hidden) return;

    const playing = !audio.paused && !audio.ended;
    const maxActive = drawBars(playing);

    if (playing || maxActive > 0.01) {
      rafId = window.requestAnimationFrame(loop);
    }
  };

  const startLoop = () => {
    if (!rafId && !document.hidden) {
      rafId = window.requestAnimationFrame(loop);
    }
  };

  audio.addEventListener('play', () => {
    setupAudioGraph();
    setStatus(true);
    startLoop();
  });

  audio.addEventListener('pause', () => {
    setStatus(false);
    startLoop(); // Cho phép các cột hạ dần mượt mà về trạng thái nghỉ
  });

  audio.addEventListener('ended', () => {
    setStatus(false);
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !audio.paused) {
      startLoop();
    }
  });

  // Vẽ khung nghỉ ban đầu
  setStatus(false);
  drawBars(false);
}
