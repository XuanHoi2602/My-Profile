import './styles/main.css';

import { BACKGROUND_VIDEOS, SKILLS, TYPEWRITER_PHRASES } from './data/config';
import { initAudioVisualizer } from './modules/audioVisualizer';
import { initBackgroundVideo } from './modules/backgroundVideo';
import { initCardTilt } from './modules/cardTilt';
import { initClock } from './modules/clock';
import { initCursorEffect } from './modules/cursorEffect';
import { initLanyard } from './modules/lanyard';
import { initSkillsMarquee } from './modules/marquee';
import { initMusicPlayer } from './modules/musicPlayer';
import { initSpriteCanvas } from './modules/spriteCanvas';
import { initTypewriter } from './modules/typewriter';

function bootstrap(): void {
  initClock(document.getElementById('time'), document.getElementById('date'));

  initLanyard(
    document.getElementById('discord-avatar') as HTMLImageElement | null,
    document.getElementById('discord-bubble')
  );

  initTypewriter(document.getElementById('typewriter-text'), TYPEWRITER_PHRASES);

  const audioEl = document.getElementById('bg-music') as HTMLAudioElement | null;

  initMusicPlayer({
    audio: audioEl,
    overlay: document.getElementById('click-to-play'),
    songTitle: document.getElementById('song-title'),
    currentTime: document.getElementById('current-time'),
    duration: document.getElementById('duration'),
    playPauseBtn: document.getElementById('play-pause-btn'),
    prevBtn: document.getElementById('prev-btn'),
    nextBtn: document.getElementById('next-btn'),
    progressBar: document.getElementById('progress-bar') as HTMLInputElement | null,
    volumeSlider: document.getElementById('volume-slider') as HTMLInputElement | null
  });

  initAudioVisualizer(
    audioEl,
    document.getElementById('audio-visualizer') as HTMLCanvasElement | null,
    document.getElementById('visualizer-status'),
    document.getElementById('visualizer-dot')
  );

  initBackgroundVideo(
    document.getElementById('bg-video-player') as HTMLVideoElement | null,
    document.querySelector<HTMLVideoElement>('.banner-video'),
    BACKGROUND_VIDEOS
  );

  initSpriteCanvas(document.getElementById('character-sprite') as HTMLCanvasElement | null);
  initSkillsMarquee(document.getElementById('skills-marquee-track'), SKILLS);
  initCardTilt();
  initCursorEffect();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
