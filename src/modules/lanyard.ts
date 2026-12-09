import { DISCORD_USER_ID, LANYARD_POLL_INTERVAL_MS } from '../data/config';

interface LanyardActivity {
  type: number;
  state?: string;
}

interface LanyardResponse {
  success: boolean;
  data?: {
    discord_user?: {
      avatar?: string | null;
    };
    activities?: LanyardActivity[];
  };
}

export function initLanyard(
  avatarEl: HTMLImageElement | null,
  bubbleEl: HTMLElement | null
): () => void {
  let lastAvatarHash: string | null = null;
  let lastStatus = '';
  let isFetching = false;

  const fetchProfile = async () => {
    if (document.hidden || isFetching) return;
    isFetching = true;

    try {
      const response = await fetch(`https://api.lanyard.rest/v1/users/${DISCORD_USER_ID}`);
      if (!response.ok) return;

      const payload: LanyardResponse = await response.json();
      if (!payload.success || !payload.data) return;

      const avatarHash = payload.data.discord_user?.avatar ?? null;
      if (avatarEl && avatarHash && avatarHash !== lastAvatarHash) {
        const ext = avatarHash.startsWith('a_') ? 'gif' : 'webp';
        avatarEl.src = `https://cdn.discordapp.com/avatars/${DISCORD_USER_ID}/${avatarHash}.${ext}?size=256`;
        lastAvatarHash = avatarHash;
      }

      const customStatus = payload.data.activities?.find((activity) => activity.type === 4);
      const statusText = customStatus?.state?.trim() ?? '';

      if (bubbleEl && statusText !== lastStatus) {
        if (statusText) {
          bubbleEl.textContent = statusText;
          bubbleEl.style.display = 'flex';
        } else {
          bubbleEl.textContent = '';
          bubbleEl.style.display = 'none';
        }
        lastStatus = statusText;
      }
    } catch (error) {
      console.warn('Không thể tải trạng thái Lanyard:', error);
    } finally {
      isFetching = false;
    }
  };

  void fetchProfile();
  const intervalId = window.setInterval(() => {
    void fetchProfile();
  }, LANYARD_POLL_INTERVAL_MS);

  const onVisibilityChange = () => {
    if (!document.hidden) {
      void fetchProfile();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    window.clearInterval(intervalId);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
