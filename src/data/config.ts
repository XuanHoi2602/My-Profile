export const DISCORD_USER_ID = '756405530960068628';

export const LANYARD_POLL_INTERVAL_MS = 30_000;

export const TYPEWRITER_PHRASES: readonly string[] = [
  'Striving for success...',
  '成功を目指して努力する...',
  'Trying to get better...',
  'より良くしようとしている'
];

export const BACKGROUND_VIDEOS: readonly string[] = [
  './assets/background.webm',
  './assets/background1.webm',
  './assets/background3.mp4'
];

export interface SkillIcon {
  readonly name: string;
  readonly iconUrl: string;
  readonly invertOnDark?: boolean;
}

export const SKILLS: readonly SkillIcon[] = [
  { name: 'Python', iconUrl: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/python/python-original.svg' },
  { name: 'SQLite3', iconUrl: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/sqlite/sqlite-original.svg' },
  { name: 'JavaScript', iconUrl: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/javascript/javascript-original.svg' },
  { name: 'TypeScript', iconUrl: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/typescript/typescript-original.svg' },
  { name: 'HTML5', iconUrl: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/html5/html5-original.svg' },
  { name: 'CSS3', iconUrl: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/css3/css3-original.svg' },
  { name: 'Rust', iconUrl: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/rust/rust-original.svg', invertOnDark: true },
  { name: 'C#', iconUrl: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/csharp/csharp-original.svg' },
  { name: 'Unity', iconUrl: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/unity/unity-original.svg', invertOnDark: true }
];
