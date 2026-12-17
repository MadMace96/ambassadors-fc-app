import { escapeHtml } from '../../shared/utils/text.ts';

export type TeamDivisionKey = 'boys' | 'girls' | 'coed';

export const DIVISION_ORDER: TeamDivisionKey[] = ['boys', 'girls', 'coed'];

export const DIVISION_LABELS: Record<TeamDivisionKey, string> = {
  boys: 'Boys Teams',
  girls: 'Girls Teams',
  coed: 'Coed Teams'
};

export const DIVISION_SHORT_LABELS: Record<TeamDivisionKey, string> = {
  boys: 'Boys',
  girls: 'Girls',
  coed: 'Coed'
};

export const CHEVRON_DOWN_SVG =
  '<svg class="perm-dd-chevron" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">' +
  '<path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
  '</svg>';

const CHECK_SVG =
  '<svg class="perm-dd-check" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">' +
  '<path d="M3.2 8.4l3.1 3.1 6.5-6.6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
  '</svg>';

const SAFE_HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export function sanitizeSwatchColor(raw: unknown): string {
  const trimmed = String(raw || '').trim();
  return SAFE_HEX_COLOR_RE.test(trimmed) ? trimmed : '#0A2647';
}

export function classifyTeamDivision(team: { name?: string; gender?: string }): TeamDivisionKey {
  const gender = String(team.gender || '').trim().toLowerCase();
  if (gender === 'boys' || gender === 'boy' || gender === 'male') return 'boys';
  if (gender === 'girls' || gender === 'girl' || gender === 'female') return 'girls';
  const name = String(team.name || '').trim();
  if (/\bgirls?\b/i.test(name) || /\bfemale\b/i.test(name) || /\bwomen\b/i.test(name)) return 'girls';
  if (/\bboys?\b/i.test(name) || /\bmale\b/i.test(name) || /\bmen\b/i.test(name)) return 'boys';
  return 'coed';
}

export interface TeamDropdownOption {
  name: string;
  gender?: string;
  color?: string;
}

export interface DivisionNavItem {
  tabId: string;
  label: string;
  swatchColor: string;
  count: number;
  pendingCount: number;
}

interface ActiveFloatingMenu {
  kind: 'division' | 'team-access';
  key: string;
  trigger: HTMLButtonElement;
  menu: HTMLDivElement;
  cleanup: () => void;
  isDirty: () => boolean;
  onFlush?: () => void;
}

let activeMenu: ActiveFloatingMenu | null = null;

export function isPermissionsMenuOpenFor(kind: 'division' | 'team-access', key: string): boolean {
  return Boolean(activeMenu && activeMenu.kind === kind && activeMenu.key === key && activeMenu.menu.isConnected);
}

export function hasPendingPermissionsMenuFlush(): boolean {
  return Boolean(activeMenu && activeMenu.isDirty());
}

export function closePermissionsFloatingMenu(options?: { flush?: boolean; restoreFocus?: boolean }): void {
  const current = activeMenu;
  if (!current) return;
  activeMenu = null;
  const shouldFlush = Boolean(options?.flush && current.isDirty() && current.onFlush);
  const trigger = current.trigger;
  const onFlush = current.onFlush;
  current.cleanup();
  trigger.setAttribute('aria-expanded', 'false');
  trigger.classList.remove('is-open');
  if (current.menu.isConnected) current.menu.remove();
  if (shouldFlush && onFlush) onFlush();
  if (options?.restoreFocus && trigger.isConnected) trigger.focus();
}

function positionFloatingMenu(trigger: HTMLButtonElement, menu: HTMLDivElement, minWidthPx: number): void {
  if (menu.classList.contains('is-sheet')) { menu.style.visibility = 'visible'; return; }
  const rect = trigger.getBoundingClientRect();
  const margin = 8;
  const gap = 6;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const targetWidth = Math.min(Math.max(rect.width, minWidthPx), vw - margin * 2);
  menu.style.width = Math.round(targetWidth) + 'px';
  menu.style.visibility = 'hidden';
  menu.style.top = '0px';
  menu.style.left = '0px';

  const measuredHeight = menu.getBoundingClientRect().height || 220;
  const spaceBelow = vh - rect.bottom - margin - gap;
  const spaceAbove = rect.top - margin - gap;
  const openAbove = spaceBelow < Math.min(measuredHeight, 220) && spaceAbove > spaceBelow;
  const availHeight = Math.max(150, Math.min(380, openAbove ? spaceAbove : spaceBelow));
  menu.style.maxHeight = Math.round(availHeight) + 'px';

  const finalHeight = Math.min(measuredHeight, availHeight);
  const top = openAbove ? Math.max(margin, rect.top - gap - finalHeight) : Math.min(vh - margin - finalHeight, rect.bottom + gap);
  const left = Math.max(margin, Math.min(rect.left, vw - margin - targetWidth));

  menu.style.top = Math.round(top) + 'px';
  menu.style.left = Math.round(left) + 'px';
  menu.style.visibility = 'visible';
  menu.classList.toggle('is-above', openAbove);
}

function mountFloatingMenu(params: {
  kind: 'division' | 'team-access';
  key: string;
  trigger: HTMLButtonElement;
  menu: HTMLDivElement;
  minWidthPx: number;
  isDirty?: () => boolean;
  onFlush?: () => void;
}): void {
  const { kind, key, trigger, menu, minWidthPx, isDirty, onFlush } = params;
  const isSheet = window.innerWidth <= 720 || document.documentElement.classList.contains('mobile-preview-frame');
  let backdrop: HTMLDivElement | null = null;
  if (isSheet) {
    backdrop = document.createElement('div');
    backdrop.className = 'perm-float-backdrop';
    backdrop.onclick = e => { e.stopPropagation(); closePermissionsFloatingMenu({ flush: true, restoreFocus: false }); };
    document.body.appendChild(backdrop);
    menu.classList.add('is-sheet');
  }
  document.body.appendChild(menu);
  trigger.setAttribute('aria-expanded', 'true');
  trigger.classList.add('is-open');
  positionFloatingMenu(trigger, menu, minWidthPx);

  const onDocClick = (e: MouseEvent) => {
    const target = e.target as Node | null;
    if (!target || menu.contains(target) || trigger.contains(target)) return;
    closePermissionsFloatingMenu({ flush: true, restoreFocus: false });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    closePermissionsFloatingMenu({ flush: true, restoreFocus: true });
  };
  const onScroll = (e: Event) => {
    const target = e.target as Node | null;
    if (isSheet || (target && menu.contains(target))) return;
    closePermissionsFloatingMenu({ flush: true, restoreFocus: false });
  };
  const onResize = () => {
    if (!trigger.isConnected || !menu.isConnected) { closePermissionsFloatingMenu({ flush: false }); return; }
    positionFloatingMenu(trigger, menu, minWidthPx);
  };

  let attached = false;
  const attachTimer = window.setTimeout(() => {
    if (activeMenu && activeMenu.menu === menu) { document.addEventListener('click', onDocClick); attached = true; }
  }, 0);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onResize);

  activeMenu = {
    kind, key, trigger, menu, isDirty: isDirty || (() => false), onFlush,
    cleanup: () => {
      window.clearTimeout(attachTimer);
      if (attached) document.removeEventListener('click', onDocClick);
      if (backdrop && backdrop.isConnected) backdrop.remove();
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    }
  };
}

export function openDivisionTeamsMenu(params: {
  division: TeamDivisionKey;
  trigger: HTMLButtonElement;
  items: DivisionNavItem[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  focusFirst?: boolean;
}): void {
  const { division, trigger, items, activeTabId, onSelectTab, focusFirst } = params;
  const menu = document.createElement('div');
  menu.id = 'permFloatingDropdownMenu';
  menu.className = 'perm-float-menu perm-float-menu--nav';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', DIVISION_LABELS[division]);

  const countLabel = items.length + ' ' + (items.length === 1 ? 'team' : 'teams');
  const bodyHtml =
    items.length === 0
      ? '<div class="perm-menu-empty">No ' + escapeHtml(DIVISION_SHORT_LABELS[division].toLowerCase()) + ' teams yet.</div>'
      : items
          .map(item => {
            const isSelected = item.tabId === activeTabId;
            const metaText = item.pendingCount > 0 ? item.count + ' · ' + item.pendingCount + ' pending' : String(item.count);
            return (
              '<button type="button" role="menuitemradio" class="perm-menu-nav-item' +
              (isSelected ? ' is-selected' : '') +
              '" data-tab-id="' + escapeHtml(item.tabId) +
              '" aria-checked="' + (isSelected ? 'true' : 'false') + '">' +
                '<span class="perm-menu-item-main">' +
                  '<span class="perm-menu-swatch" style="background:' + escapeHtml(item.swatchColor) + ';" aria-hidden="true"></span>' +
                  '<span class="perm-menu-item-label">' + escapeHtml(item.label) + '</span>' +
                '</span>' +
                '<span class="perm-menu-item-end">' +
                  '<span class="perm-menu-item-count">' + escapeHtml(metaText) + '</span>' +
                  (isSelected ? CHECK_SVG : '<span class="perm-dd-check-spacer" aria-hidden="true"></span>') +
                '</span>' +
              '</button>'
            );
          })
          .join('');

  menu.innerHTML =
    '<div class="perm-menu-header">' +
      '<span class="perm-menu-title">' + escapeHtml(DIVISION_LABELS[division]) + '</span>' +
      '<span class="perm-menu-meta">' + escapeHtml(countLabel) + '</span>' +
    '</div>' +
    '<div class="perm-menu-list">' + bodyHtml + '</div>';

  mountFloatingMenu({ kind: 'division', key: division, trigger, menu, minWidthPx: 235 });

  const optionBtns = Array.from(menu.querySelectorAll('.perm-menu-nav-item')) as HTMLButtonElement[];
  optionBtns.forEach((btn, idx) => {
    btn.onclick = () => {
      const tabId = btn.getAttribute('data-tab-id') || '';
      closePermissionsFloatingMenu({ flush: false, restoreFocus: false });
      if (tabId) onSelectTab(tabId);
    };
    btn.onkeydown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        optionBtns[(idx + 1) % optionBtns.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        optionBtns[(idx - 1 + optionBtns.length) % optionBtns.length]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        optionBtns[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        optionBtns[optionBtns.length - 1]?.focus();
      }
    };
  });

  if (focusFirst && optionBtns.length > 0) {
    const activeBtn = optionBtns.find(b => b.classList.contains('is-selected')) || optionBtns[0];
    activeBtn.focus();
  }
}

export function renderTeamAccessTriggerHtml(params: {
  email: string;
  userName?: string;
  selectedTeams: string[];
  allTeams: TeamDropdownOption[];
}): string {
  const { email, userName, selectedTeams, allTeams } = params;
  const validSet = new Set(allTeams.map(t => t.name));
  const selected = selectedTeams.filter(name => validSet.has(name));
  const total = allTeams.length;
  const title = selected.length > 0 ? selected.join(', ') : 'No teams assigned';

  let contentHtml = '';
  let stateClass = '';
  if (selected.length === 0) {
    stateClass = ' is-empty';
    contentHtml = '<span class="perm-team-picker-text">Select teams</span>';
  } else if (selected.length === 1) {
    const match = allTeams.find(t => t.name === selected[0]);
    const color = sanitizeSwatchColor(match?.color);
    contentHtml =
      '<span class="perm-team-picker-value">' +
        '<span class="perm-menu-swatch" style="background:' + escapeHtml(color) + ';" aria-hidden="true"></span>' +
        '<span class="perm-team-picker-text">' + escapeHtml(selected[0]) + '</span>' +
      '</span>';
  } else if (total > 1 && selected.length === total) {
    stateClass = ' is-all';
    contentHtml = '<span class="perm-team-picker-text">All teams (' + total + ')</span>';
  } else {
    contentHtml = '<span class="perm-team-picker-text">' + selected.length + ' teams selected</span>';
  }

  return (
    '<button type="button" class="perm-team-picker-btn' + stateClass + '"' +
    ' data-email="' + escapeHtml(email) + '"' +
    ' aria-haspopup="dialog"' +
    ' aria-expanded="false"' +
    ' aria-label="Team access for ' + escapeHtml(userName || email) + ': ' + escapeHtml(title) + '"' +
    ' title="' + escapeHtml(title) + '">' +
      contentHtml +
      CHEVRON_DOWN_SVG +
    '</button>'
  );
}

function updateTriggerButton(
  trigger: HTMLButtonElement,
  email: string,
  userName: string | undefined,
  selectedTeams: string[],
  allTeams: TeamDropdownOption[]
): void {
  const wrap = document.createElement('div');
  wrap.innerHTML = renderTeamAccessTriggerHtml({ email, userName, selectedTeams, allTeams });
  const fresh = wrap.firstElementChild as HTMLButtonElement | null;
  if (!fresh) return;
  trigger.className = fresh.className + (activeMenu && activeMenu.trigger === trigger ? ' is-open' : '');
  trigger.title = fresh.title;
  trigger.setAttribute('aria-label', fresh.getAttribute('aria-label') || '');
  trigger.innerHTML = fresh.innerHTML;
}

export function openTeamAccessMultiMenu(params: {
  email: string;
  userName?: string;
  trigger: HTMLButtonElement;
  initialTeams: string[];
  allTeams: TeamDropdownOption[];
  onSaveTeams: (nextTeams: string[]) => string[];
  onCommitClose: (summary: { finalTeams: string[]; added: string[]; removed: string[] }) => void;
}): void {
  const { email, userName, trigger, initialTeams, allTeams, onSaveTeams, onCommitClose } = params;
  const baseline = new Set(initialTeams);
  let currentSet = new Set(initialTeams);
  let dirty = false;

  const grouped: Record<TeamDivisionKey, TeamDropdownOption[]> = { boys: [], girls: [], coed: [] };
  allTeams.forEach(t => grouped[classifyTeamDivision(t)].push(t));

  const menu = document.createElement('div');
  menu.id = 'permFloatingDropdownMenu';
  menu.className = 'perm-float-menu perm-float-menu--multi';
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-label', 'Select teams for ' + (userName || email));

  const sectionsHtml = DIVISION_ORDER.filter(div => grouped[div].length > 0)
    .map(div => {
      const rows = grouped[div]
        .map(t => {
          const checked = currentSet.has(t.name);
          return (
            '<label class="perm-menu-check-item' + (checked ? ' is-checked' : '') + '">' +
              '<input type="checkbox" class="perm-team-cb" data-team="' + escapeHtml(t.name) + '"' + (checked ? ' checked' : '') + '>' +
              '<span class="perm-menu-swatch" style="background:' + escapeHtml(sanitizeSwatchColor(t.color)) + ';" aria-hidden="true"></span>' +
              '<span class="perm-menu-item-label">' + escapeHtml(t.name) + '</span>' +
            '</label>'
          );
        })
        .join('');
      return (
        '<div class="perm-menu-group" data-division="' + div + '">' +
          '<div class="perm-menu-group-label">' + escapeHtml(DIVISION_LABELS[div]) + '</div>' +
          rows +
        '</div>'
      );
    })
    .join('');

  const searchHtml =
    allTeams.length >= 10
      ? '<div class="perm-menu-search-wrap">' +
          '<input type="search" class="input perm-menu-search" placeholder="Filter teams..." aria-label="Filter teams">' +
        '</div>'
      : '';

  menu.innerHTML =
    '<div class="perm-menu-header">' +
      '<span class="perm-menu-meta perm-menu-selected-count"></span>' +
      (allTeams.length > 0
        ? '<button type="button" class="perm-menu-link-btn perm-menu-toggle-all"></button>'
        : '') +
    '</div>' +
    searchHtml +
    '<div class="perm-menu-list">' +
      (sectionsHtml || '<div class="perm-menu-empty">No teams created yet.</div>') +
    '</div>' +
    '<div class="perm-menu-footer">' +
      '<button type="button" class="btn btn-primary btn-sm perm-menu-done-btn">Done</button>' +
    '</div>';

  const countEl = menu.querySelector('.perm-menu-selected-count');
  const toggleAllBtn = menu.querySelector('.perm-menu-toggle-all') as HTMLButtonElement | null;
  const searchInp = menu.querySelector('.perm-menu-search') as HTMLInputElement | null;
  const doneBtn = menu.querySelector('.perm-menu-done-btn') as HTMLButtonElement | null;
  const checkboxes = Array.from(menu.querySelectorAll('input.perm-team-cb')) as HTMLInputElement[];

  const syncUi = () => {
    const selectedCount = allTeams.filter(t => currentSet.has(t.name)).length;
    if (countEl) countEl.textContent = selectedCount + ' of ' + allTeams.length + ' selected';
    if (toggleAllBtn) toggleAllBtn.textContent = selectedCount === allTeams.length && allTeams.length > 0 ? 'Clear' : 'Select all';
    checkboxes.forEach(cb => {
      const teamName = cb.getAttribute('data-team') || '';
      const isChecked = currentSet.has(teamName);
      cb.checked = isChecked;
      cb.closest('.perm-menu-check-item')?.classList.toggle('is-checked', isChecked);
    });
    updateTriggerButton(trigger, email, userName, Array.from(currentSet), allTeams);
  };

  const applyTeams = (next: string[]) => {
    const resolved = onSaveTeams(next);
    currentSet = new Set(resolved);
    dirty = true;
    syncUi();
  };

  syncUi();

  checkboxes.forEach(cb => {
    cb.onchange = () => {
      const teamName = cb.getAttribute('data-team') || '';
      if (!teamName) return;
      const next = new Set(currentSet);
      if (cb.checked) next.add(teamName);
      else next.delete(teamName);
      applyTeams(Array.from(next));
    };
  });

  if (toggleAllBtn) {
    toggleAllBtn.onclick = () => {
      const allSelected = allTeams.length > 0 && allTeams.every(t => currentSet.has(t.name));
      applyTeams(allSelected ? [] : allTeams.map(t => t.name));
    };
  }

  if (searchInp) {
    searchInp.oninput = () => {
      const q = searchInp.value.trim().toLowerCase();
      menu.querySelectorAll('.perm-menu-group').forEach(group => {
        let visibleInGroup = 0;
        group.querySelectorAll('.perm-menu-check-item').forEach(item => {
          const text = (item.textContent || '').toLowerCase();
          const show = !q || text.includes(q);
          (item as HTMLElement).hidden = !show;
          if (show) visibleInGroup++;
        });
        (group as HTMLElement).hidden = visibleInGroup === 0;
      });
    };
  }

  if (doneBtn) {
    doneBtn.onclick = () => closePermissionsFloatingMenu({ flush: true, restoreFocus: true });
  }

  mountFloatingMenu({
    kind: 'team-access',
    key: email,
    trigger,
    menu,
    minWidthPx: 256,
    isDirty: () => dirty,
    onFlush: () => {
      const finalTeams = allTeams.map(t => t.name).filter(name => currentSet.has(name));
      const added = finalTeams.filter(name => !baseline.has(name));
      const removed = Array.from(baseline).filter(name => !currentSet.has(name));
      onCommitClose({ finalTeams, added, removed });
    }
  });

  if (searchInp) {
    searchInp.focus();
  }
}
