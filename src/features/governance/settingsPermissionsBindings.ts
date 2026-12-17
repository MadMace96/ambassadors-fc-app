import {
  isPendingPermissionsUser,
  type PermissionsTabDefinition,
  type PermissionsTabId
} from './settingsPermissionsGroups.ts';
import {
  closePermissionsFloatingMenu,
  hasPendingPermissionsMenuFlush,
  isPermissionsMenuOpenFor,
  openDivisionTeamsMenu,
  openTeamAccessMultiMenu,
  sanitizeSwatchColor,
  type TeamDivisionKey,
  type TeamDropdownOption
} from './settingsTeamDropdowns.ts';

export interface PendingMenuReopen {
  kind: 'division' | 'team-access';
  key: string;
  focusFirst?: boolean;
}

export interface TeamAccessBindingsParams {
  users: Array<Record<string, any>>;
  resolvedTeams: TeamDropdownOption[];
  computeUserPermissions: (
    email: string,
    options?: { skipAdminPreview?: boolean }
  ) => {
    role: string;
    teams: string[];
    libraryAccess: { drills: boolean; videos: boolean };
  };
  saveUserAccessProfile: (email: string, profile: Record<string, any>) => void;
  persistCurrentTeamState: () => unknown;
  applyAccessControlUI: () => void;
  rerender: () => void;
  showToast: (msg: string) => void;
  setPendingReopen: (next: PendingMenuReopen | null) => void;
}

export function createTeamAccessBindings(params: TeamAccessBindingsParams) {
  const {
    users,
    resolvedTeams,
    computeUserPermissions,
    saveUserAccessProfile,
    persistCurrentTeamState,
    applyAccessControlUI,
    rerender,
    showToast,
    setPendingReopen
  } = params;

  const openForRow = (triggerBtn: HTMLButtonElement, targetEmail: string): void => {
    const uObj = users.find(x => x.email === targetEmail);
    const currentPerms = computeUserPermissions(targetEmail, { skipAdminPreview: true });
    openTeamAccessMultiMenu({
      email: targetEmail,
      userName: uObj && uObj.name,
      trigger: triggerBtn,
      initialTeams: currentPerms.teams,
      allTeams: resolvedTeams,
      onSaveTeams: nextTeams => {
        const latestPerms = computeUserPermissions(targetEmail, { skipAdminPreview: true });
        saveUserAccessProfile(targetEmail, {
          name: (uObj && uObj.name) || targetEmail.split('@')[0],
          role: latestPerms.role,
          teams: nextTeams,
          libraryAccess: latestPerms.libraryAccess
        });
        persistCurrentTeamState();
        applyAccessControlUI();
        const resolved = computeUserPermissions(targetEmail, { skipAdminPreview: true }).teams;
        if (uObj) uObj.teams = resolved;
        return resolved;
      },
      onCommitClose: ({ finalTeams, added, removed }) => {
        rerender();
        if (added.length === 1 && removed.length === 0) {
          showToast('Granted ' + added[0] + ' for ' + targetEmail);
        } else if (removed.length === 1 && added.length === 0) {
          showToast('Removed ' + removed[0] + ' for ' + targetEmail);
        } else if (added.length > 0 || removed.length > 0) {
          showToast(
            'Updated team access for ' +
              targetEmail +
              ' (' +
              finalTeams.length +
              ' ' +
              (finalTeams.length === 1 ? 'team' : 'teams') +
              ')'
          );
        }
      }
    });
  };

  const bindButtons = (container: HTMLElement): void => {
    container.querySelectorAll('.perm-team-picker-btn').forEach(el => {
      const btn = el as HTMLButtonElement;
      btn.onclick = (e: MouseEvent) => {
        e.stopPropagation();
        const targetEmail = btn.getAttribute('data-email') || '';
        if (!targetEmail) return;
        if (isPermissionsMenuOpenFor('team-access', targetEmail)) {
          closePermissionsFloatingMenu({ flush: true, restoreFocus: true });
          return;
        }
        if (hasPendingPermissionsMenuFlush()) {
          setPendingReopen({ kind: 'team-access', key: targetEmail });
          closePermissionsFloatingMenu({ flush: true });
          return;
        }
        closePermissionsFloatingMenu({ flush: false });
        openForRow(btn, targetEmail);
      };
    });
  };

  return { openForRow, bindButtons };
}

export function bindPermissionsTabBar(params: {
  container: HTMLElement;
  tabs: PermissionsTabDefinition[];
  getActiveTab: () => PermissionsTabId;
  setActiveTab: (id: PermissionsTabId) => void;
  onRenderTab: (focusSelector?: string) => void;
  setPendingReopen: (next: PendingMenuReopen | null) => void;
  consumePendingReopen: () => PendingMenuReopen | null;
  openTeamForRow: (btn: HTMLButtonElement, email: string) => void;
}): void {
  const {
    container,
    tabs,
    getActiveTab,
    setActiveTab,
    onRenderTab,
    setPendingReopen,
    consumePendingReopen,
    openTeamForRow
  } = params;

  const openDivision = (btn: HTMLButtonElement, division: TeamDivisionKey, focusFirst = false): void => {
    const items = tabs
      .filter(t => t.kind === 'team-players' && t.division === division)
      .map(t => ({
        tabId: t.id,
        label: t.label,
        swatchColor: sanitizeSwatchColor(t.swatchColor),
        count: t.users.length,
        pendingCount: t.users.filter(isPendingPermissionsUser).length
      }));
    openDivisionTeamsMenu({
      division,
      trigger: btn,
      items,
      activeTabId: getActiveTab(),
      focusFirst,
      onSelectTab: nextId => {
        setActiveTab(nextId);
        onRenderTab(focusFirst ? '#permDivTab-' + division : undefined);
      }
    });
  };

  const tabButtons = Array.from(container.querySelectorAll('.perm-role-tab-btn')) as HTMLButtonElement[];
  tabButtons.forEach((btn, idx) => {
    const division = btn.getAttribute('data-perm-division') as TeamDivisionKey | null;
    btn.onclick = (e: MouseEvent) => {
      if (division) {
        e.stopPropagation();
        if (isPermissionsMenuOpenFor('division', division)) {
          closePermissionsFloatingMenu({ flush: false, restoreFocus: true });
          return;
        }
        if (hasPendingPermissionsMenuFlush()) {
          setPendingReopen({ kind: 'division', key: division });
          closePermissionsFloatingMenu({ flush: true });
          return;
        }
        closePermissionsFloatingMenu({ flush: false });
        openDivision(btn, division, false);
        return;
      }
      const nextId = btn.getAttribute('data-perm-tab');
      if (!nextId || nextId === getActiveTab()) return;
      setActiveTab(nextId);
      if (hasPendingPermissionsMenuFlush()) {
        closePermissionsFloatingMenu({ flush: true });
        return;
      }
      closePermissionsFloatingMenu({ flush: false });
      onRenderTab();
    };
    btn.onkeydown = (e: KeyboardEvent) => {
      if (division && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.stopPropagation();
        if (hasPendingPermissionsMenuFlush()) {
          setPendingReopen({ kind: 'division', key: division, focusFirst: true });
          closePermissionsFloatingMenu({ flush: true });
          return;
        }
        closePermissionsFloatingMenu({ flush: false });
        openDivision(btn, division, true);
        return;
      }
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabButtons.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabButtons.length - 1;
      if (nextIdx === -1) return;
      e.preventDefault();
      const targetBtn = tabButtons[nextIdx];
      if (targetBtn.getAttribute('data-perm-division')) {
        tabButtons.forEach(b => { b.tabIndex = b === targetBtn ? 0 : -1; });
        targetBtn.focus();
        return;
      }
      const nextId = targetBtn.getAttribute('data-perm-tab');
      if (!nextId) return;
      setActiveTab(nextId);
      if (hasPendingPermissionsMenuFlush()) {
        closePermissionsFloatingMenu({ flush: true });
        return;
      }
      closePermissionsFloatingMenu({ flush: false });
      onRenderTab('#' + targetBtn.id);
    };
  });

  const mobileSelect = container.querySelector('#permRoleMobileSelect') as HTMLSelectElement | null;
  if (mobileSelect) {
    mobileSelect.onchange = () => {
      const nextId = mobileSelect.value;
      if (!nextId || nextId === getActiveTab()) return;
      setActiveTab(nextId);
      if (hasPendingPermissionsMenuFlush()) {
        closePermissionsFloatingMenu({ flush: true });
        return;
      }
      closePermissionsFloatingMenu({ flush: false });
      onRenderTab();
    };
  }

  const reopen = consumePendingReopen();
  if (!reopen) return;
  if (reopen.kind === 'division') {
    const divBtn = tabButtons.find(b => b.getAttribute('data-perm-division') === reopen.key);
    if (divBtn) openDivision(divBtn, reopen.key as TeamDivisionKey, Boolean(reopen.focusFirst));
  } else {
    const rowBtns = Array.from(container.querySelectorAll('.perm-team-picker-btn')) as HTMLButtonElement[];
    const rowBtn = rowBtns.find(b => b.getAttribute('data-email') === reopen.key);
    if (rowBtn) openTeamForRow(rowBtn, reopen.key);
  }
}
