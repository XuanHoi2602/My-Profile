import type { SkillIcon } from '../data/config';

function createSkillGroup(skills: readonly SkillIcon[], ariaHidden: boolean): HTMLDivElement {
  const group = document.createElement('div');
  group.className = 'marquee-group';
  if (ariaHidden) {
    group.setAttribute('aria-hidden', 'true');
  }

  for (const skill of skills) {
    const img = document.createElement('img');
    img.src = skill.iconUrl;
    img.alt = ariaHidden ? '' : skill.name;
    img.title = skill.name;
    img.width = 30;
    img.height = 30;
    img.loading = 'lazy';
    img.decoding = 'async';
    if (skill.invertOnDark) {
      img.className = 'skill-icon-invert';
    }
    group.appendChild(img);
  }

  return group;
}

/**
 * Nhân bản đầy đủ 2 nhóm giống hệt nhau để animation translate3d(-50%) lặp vô tận không bị giật.
 */
export function initSkillsMarquee(
  trackEl: HTMLElement | null,
  skills: readonly SkillIcon[]
): void {
  if (!trackEl || skills.length === 0) return;

  trackEl.textContent = '';
  trackEl.appendChild(createSkillGroup(skills, false));
  trackEl.appendChild(createSkillGroup(skills, true));
}

export function initSkillsGrid(
  gridEl: HTMLElement | null,
  skills: readonly SkillIcon[]
): void {
  if (!gridEl || skills.length === 0) return;

  const fragment = document.createDocumentFragment();

  for (const skill of skills) {
    const chip = document.createElement('div');
    chip.className = 'skill-chip';

    const iconWrap = document.createElement('span');
    iconWrap.className = 'skill-chip-icon';

    const img = document.createElement('img');
    img.src = skill.iconUrl;
    img.alt = skill.name;
    img.width = 20;
    img.height = 20;
    img.loading = 'lazy';
    img.decoding = 'async';
    if (skill.invertOnDark) {
      img.className = 'skill-icon-invert';
    }

    const label = document.createElement('span');
    label.textContent = skill.name;

    iconWrap.appendChild(img);
    chip.appendChild(iconWrap);
    chip.appendChild(label);
    fragment.appendChild(chip);
  }

  gridEl.textContent = '';
  gridEl.appendChild(fragment);
}
