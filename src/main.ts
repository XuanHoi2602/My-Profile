import './styles/main.css';

import { BACKGROUND_VIDEOS, SKILLS, TYPEWRITER_PHRASES } from './data/config';
import { initAudioVisualizer } from './modules/audioVisualizer';
import { initBackgroundVideo } from './modules/backgroundVideo';
import { initCardTilt } from './modules/cardTilt';
import { initClock } from './modules/clock';
import { initCursorEffect } from './modules/cursorEffect';
import { initLanyard } from './modules/lanyard';
import { initLyricsEngine } from './modules/lyricsEngine';
import { initSkillsGrid, initSkillsMarquee } from './modules/marquee';
import { initMusicPlayer } from './modules/musicPlayer';
import { initScrollNavigation } from './modules/scrollNavigation';
import { initSpriteCanvas } from './modules/spriteCanvas';
import { initTypewriter } from './modules/typewriter';

function bootstrap(): void {
  const overlayEl = document.getElementById('click-to-play');

  initScrollNavigation({
    container: document.getElementById('snap-container'),
    progressBar: document.getElementById('scroll-progress'),
    overlay: overlayEl
  });

  initClock(document.getElementById('time'), document.getElementById('date'));

  initLanyard(
    document.getElementById('discord-avatar') as HTMLImageElement | null,
    document.getElementById('discord-bubble')
  );

  initTypewriter(document.getElementById('typewriter-text'), TYPEWRITER_PHRASES);

  const audioEl = document.getElementById('bg-music') as HTMLAudioElement | null;

  const visualizer = initAudioVisualizer(
    audioEl,
    document.getElementById('audio-visualizer') as HTMLCanvasElement | null,
    document.getElementById('visualizer-status'),
    document.getElementById('visualizer-dot')
  );

  let seekMusicTo: ((seconds: number) => void) | null = null;

  const lyrics = initLyricsEngine({
    visualizerCard: document.getElementById('visualizer-card'),
    stage: document.getElementById('lyrics-stage'),
    viewport: document.getElementById('lyrics-viewport'),
    track: document.getElementById('lyrics-track'),
    onSeek: (seconds) => {
      seekMusicTo?.(seconds);
    }
  });

  const player = initMusicPlayer({
    audio: audioEl,
    ytHost: document.getElementById('yt-player-host'),
    overlay: overlayEl,
    songTitle: document.getElementById('song-title'),
    currentTime: document.getElementById('current-time'),
    duration: document.getElementById('duration'),
    playPauseBtn: document.getElementById('play-pause-btn'),
    prevBtn: document.getElementById('prev-btn'),
    nextBtn: document.getElementById('next-btn'),
    progressBar: document.getElementById('progress-bar') as HTMLInputElement | null,
    volumeSlider: document.getElementById('volume-slider') as HTMLInputElement | null,
    trackCounter: document.getElementById('track-counter'),
    playlistHeading: document.getElementById('playlist-heading'),
    playlistTotal: document.getElementById('playlist-total'),
    playlistList: document.getElementById('playlist-list'),
    miniPlayBtn: document.getElementById('mini-play-btn'),
    miniSongTitle: document.getElementById('mini-song-title'),
    miniEq: document.getElementById('mini-eq'),
    onPlaybackChange: (snapshot) => {
      visualizer.setPlaybackState(snapshot);
    },
    onTrackChange: (track) => {
      lyrics.loadTrack(track);
    },
    onTimeUpdate: (timeSec, durationSec) => {
      lyrics.updateTime(timeSec, durationSec);
    }
  });
  seekMusicTo = player.seekTo;

  initBackgroundVideo(
    document.getElementById('bg-video-player') as HTMLVideoElement | null,
    document.querySelector<HTMLVideoElement>('.banner-video'),
    BACKGROUND_VIDEOS
  );

  initSpriteCanvas(document.getElementById('character-sprite') as HTMLCanvasElement | null);
  initSkillsGrid(document.getElementById('skills-grid'), SKILLS);
  initSkillsMarquee(document.getElementById('skills-marquee-track'), SKILLS);
  initCardTilt();
  initCursorEffect();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
