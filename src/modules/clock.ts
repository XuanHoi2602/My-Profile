const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

export function initClock(timeEl: HTMLElement | null, dateEl: HTMLElement | null): () => void {
  if (!timeEl || !dateEl) return () => {};

  let lastTimeText = '';
  let lastDateText = '';

  const update = () => {
    const now = new Date();
    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const timeText = `${hours}:${minutes}`;
    const dateText = `${DAYS[now.getDay()]} • ${MONTHS[now.getMonth()]} ${now.getDate()}`;

    if (timeText !== lastTimeText) {
      timeEl.textContent = timeText;
      lastTimeText = timeText;
    }

    if (dateText !== lastDateText) {
      dateEl.textContent = dateText;
      lastDateText = dateText;
    }
  };

  update();
  const intervalId = window.setInterval(update, 1000);
  return () => window.clearInterval(intervalId);
}
