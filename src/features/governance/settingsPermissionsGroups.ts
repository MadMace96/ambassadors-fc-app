import { escapeHtml } from '../../shared/utils/text.ts';
import {
  CHEVRON_DOWN_SVG,
  classifyTeamDivision,
  DIVISION_LABELS,
  DIVISION_ORDER,
  DIVISION_SHORT_LABELS,
  sanitizeSwatchColor,
  type TeamDivisionKey
} from './settingsTeamDropdowns.ts';

export type PermissionsTabId = string;

export interface PermissionsTabDefinition {
  id: PermissionsTabId;
  kind: 'role' | 'team-players' | 'unassigned-players' | 'suspended';
  label: string;
  emptyLabel: string;
  firstColumnLabel: string;
  division?: TeamDivisionKey;
  swatchColor?: string;
  ageGroup?: string;
  teamCode?: string;
  isCalendarVisible?: boolean;
  users: Array<Record<string, any>>;
}

export interface PermissionsTeamRef {
  name: string;
  code?: string;
  ageGroup?: string;
  gender?: string;
  color?: string;
  isCalendarVisible?: boolean;
}

export function isClubAdminOrDevUser(u: Record<string, any>): boolean {
  return Boolean(u.isPrimaryAdmin || u.role === 'Club Admin');
}

export function isSuspendedOrDeniedUser(u: Record<string, any>): boolean {
  return !u.isPrimaryAdmin && (u.role === 'Suspended / No Access' || u.approvalStatus === 'denied');
}

export function isPendingPermissionsUser(u: Record<string, any>): boolean {
  return (
    !u.isPrimaryAdmin &&
    !isSuspendedOrDeniedUser(u) &&
    (u.approvalStatus === 'pending' || !u.inviteAccepted)
  );
}

function getUserSortRank(u: Record<string, any>): number {
  if (u.isPrimaryAdmin) return 0;
  if (u.approvalStatus === 'pending') return 1;
  if (isPendingPermissionsUser(u)) return 2;
  return 3;
}

export function sortPermissionUsers(users: Array<Record<string, any>>): Array<Record<string, any>> {
  return [...users].sort((a, b) => {
    const rankDiff = getUserSortRank(a) - getUserSortRank(b);
    if (rankDiff !== 0) return rankDiff;
    const nameA = String(a.name || a.email || '').toLowerCase();
    const nameB = String(b.name || b.email || '').toLowerCase();
    if (nameA !== nameB) return nameA.localeCompare(nameB);
    return String(a.email || '').toLowerCase().localeCompare(String(b.email || '').toLowerCase());
  });
}

export function buildPermissionsRoleTabs(
  users: Array<Record<string, any>>,
  teams: PermissionsTeamRef[]
): PermissionsTabDefinition[] {
  const admins: Array<Record<string, any>> = [];
  const headCoaches: Array<Record<string, any>> = [];
  const assistantCoaches: Array<Record<string, any>> = [];
  const teamManagers: Array<Record<string, any>> = [];
  const players: Array<Record<string, any>> = [];
  const suspended: Array<Record<string, any>> = [];

  for (const u of users) {
    if (isClubAdminOrDevUser(u)) {
      admins.push(u);
    } else if (isSuspendedOrDeniedUser(u)) {
      suspended.push(u);
    } else if (u.role === 'Head Coach') {
      headCoaches.push(u);
    } else if (u.role === 'Assistant Coach') {
      assistantCoaches.push(u);
    } else if (u.role === 'Team Manager') {
      teamManagers.push(u);
    } else if (u.role === 'Player') {
      players.push(u);
    } else {
      suspended.push(u);
    }
  }

  const tabs: PermissionsTabDefinition[] = [
    {
      id: 'admin',
      kind: 'role',
      label: 'Admin',
      emptyLabel: 'No admin accounts yet.',
      firstColumnLabel: 'Staff / User',
      users: sortPermissionUsers(admins)
    },
    {
      id: 'head-coach',
      kind: 'role',
      label: 'Head Coach',
      emptyLabel: 'No head coach accounts yet.',
      firstColumnLabel: 'Staff / User',
      users: sortPermissionUsers(headCoaches)
    },
    {
      id: 'assistant-coach',
      kind: 'role',
      label: 'Assistant Coach',
      emptyLabel: 'No assistant coach accounts yet.',
      firstColumnLabel: 'Staff / User',
      users: sortPermissionUsers(assistantCoaches)
    },
    {
      id: 'team-manager',
      kind: 'role',
      label: 'Team Manager',
      emptyLabel: 'No team manager accounts yet.',
      firstColumnLabel: 'Staff / User',
      users: sortPermissionUsers(teamManagers)
    }
  ];

  const sortedPlayers = sortPermissionUsers(players);
  const matchedPlayerEmails = new Set<string>();

  for (const team of teams) {
    const teamName = String(team.name || '').trim();
    if (!teamName) continue;
    const teamPlayers = sortedPlayers.filter(u => {
      const uTeams = Array.isArray(u.teams) ? u.teams : [];
      if (isPendingPermissionsUser(u)) {
        const reqTeams = Array.isArray(u.requestedTeams) ? u.requestedTeams : [];
        return reqTeams.includes(teamName) || uTeams.includes(teamName);
      }
      return uTeams.includes(teamName);
    });
    teamPlayers.forEach(u => matchedPlayerEmails.add(String(u.email || '').toLowerCase()));
    tabs.push({
      id: 'team:' + teamName,
      kind: 'team-players',
      label: teamName,
      emptyLabel: 'No players assigned to ' + teamName + ' yet.',
      firstColumnLabel: 'Player',
      division: classifyTeamDivision(team),
      swatchColor: sanitizeSwatchColor(team.color),
      ageGroup: String(team.ageGroup || '').trim(),
      teamCode: String(team.code || '').trim(),
      isCalendarVisible: Boolean(team.isCalendarVisible),
      users: teamPlayers
    });
  }

  const unassignedPlayers = sortedPlayers.filter(u => !matchedPlayerEmails.has(String(u.email || '').toLowerCase()));
  if (unassignedPlayers.length > 0) {
    tabs.push({
      id: 'unassigned-players',
      kind: 'unassigned-players',
      label: 'Unassigned Players',
      emptyLabel: 'No unassigned player accounts.',
      firstColumnLabel: 'Player',
      users: unassignedPlayers
    });
  }

  if (suspended.length > 0) {
    tabs.push({
      id: 'suspended',
      kind: 'suspended',
      label: 'Suspended',
      emptyLabel: 'No suspended or declined accounts.',
      firstColumnLabel: 'User',
      users: sortPermissionUsers(suspended)
    });
  }

  return tabs;
}

export function getActiveTabLabelledById(tab: PermissionsTabDefinition, tabIndex: number): string {
  if (tab.kind === 'team-players' && tab.division) {
    return 'permDivTab-' + tab.division;
  }
  return 'permRoleTab-' + tabIndex;
}

export function renderPermissionsTabBarHtml(
  tabs: PermissionsTabDefinition[],
  activeTabId: PermissionsTabId
): string {
  const parts: string[] = [];
  const roleTabs = tabs.filter(t => t.kind === 'role');
  const teamTabs = tabs.filter(t => t.kind === 'team-players');
  const trailingTabs = tabs.filter(t => t.kind === 'unassigned-players' || t.kind === 'suspended');

  const renderStandardTab = (tab: PermissionsTabDefinition) => {
    const idx = tabs.indexOf(tab);
    const isActive = tab.id === activeTabId;
    parts.push(
      '<button type="button" role="tab"' +
      ' id="permRoleTab-' + idx + '"' +
      ' class="perm-role-tab-btn' + (isActive ? ' active' : '') + '"' +
      ' data-perm-tab="' + escapeHtml(tab.id) + '"' +
      ' aria-selected="' + (isActive ? 'true' : 'false') + '"' +
      ' aria-controls="permRoleTabPanel"' +
      ' tabindex="' + (isActive ? '0' : '-1') + '">' +
        '<span>' + escapeHtml(tab.label) + '</span>' +
        '<span class="perm-role-tab-count">' + tab.users.length + '</span>' +
      '</button>'
    );
  };

  roleTabs.forEach(renderStandardTab);
  parts.push('<span class="perm-role-tabs-divider" aria-hidden="true"></span>');

  DIVISION_ORDER.forEach(division => {
    const divTabs = teamTabs.filter(t => t.division === division);
    if (division === 'coed' && divTabs.length === 0) return;
    const selectedTeam = divTabs.find(t => t.id === activeTabId) || null;
    const isActive = Boolean(selectedTeam);
    const displayCount = selectedTeam ? selectedTeam.users.length : divTabs.length;
    const swatchHtml =
      selectedTeam && selectedTeam.swatchColor
        ? '<span class="perm-role-tab-swatch" style="background:' + escapeHtml(selectedTeam.swatchColor) + ';" aria-hidden="true"></span>'
        : '';
    const labelHtml = selectedTeam
      ? '<span class="perm-div-tab-label"><span class="perm-div-tab-prefix">' +
        escapeHtml(DIVISION_SHORT_LABELS[division]) + ' · </span>' + escapeHtml(selectedTeam.label) + '</span>'
      : '<span class="perm-div-tab-label">' + escapeHtml(DIVISION_LABELS[division]) + '</span>';
    const title = selectedTeam
      ? DIVISION_LABELS[division] + ' — ' + selectedTeam.label
      : DIVISION_LABELS[division] + ' (' + divTabs.length + ' ' + (divTabs.length === 1 ? 'team' : 'teams') + ')';

    parts.push(
      '<button type="button" role="tab"' +
      ' id="permDivTab-' + division + '"' +
      ' class="perm-role-tab-btn perm-div-tab-btn' + (isActive ? ' active' : '') + '"' +
      ' data-perm-division="' + division + '"' +
      ' aria-haspopup="menu"' +
      ' aria-expanded="false"' +
      ' aria-selected="' + (isActive ? 'true' : 'false') + '"' +
      ' aria-controls="permRoleTabPanel"' +
      ' title="' + escapeHtml(title) + '"' +
      ' tabindex="' + (isActive ? '0' : '-1') + '">' +
        swatchHtml +
        labelHtml +
        '<span class="perm-role-tab-count">' + displayCount + '</span>' +
        CHEVRON_DOWN_SVG +
      '</button>'
    );
  });

  if (trailingTabs.length > 0) {
    parts.push('<span class="perm-role-tabs-divider" aria-hidden="true"></span>');
    trailingTabs.forEach(renderStandardTab);
  }

  return (
    renderPermissionsMobileSelectHtml(roleTabs, teamTabs, trailingTabs, activeTabId) +
    '<div class="perm-role-tabs" role="tablist" aria-label="Filter permissions by role or team division">' + parts.join('') + '</div>'
  );
}

function formatMobileTabOptionLabel(tab: PermissionsTabDefinition): string {
  const pending = tab.users.filter(isPendingPermissionsUser).length;
  const suffix = pending > 0 ? tab.users.length + ' · ' + pending + ' pending' : String(tab.users.length);
  return tab.label + ' (' + suffix + ')';
}

function renderPermissionsMobileSelectHtml(
  roleTabs: PermissionsTabDefinition[],
  teamTabs: PermissionsTabDefinition[],
  trailingTabs: PermissionsTabDefinition[],
  activeTabId: PermissionsTabId
): string {
  const renderOpt = (tab: PermissionsTabDefinition) =>
    '<option value="' + escapeHtml(tab.id) + '"' + (tab.id === activeTabId ? ' selected' : '') + '>' +
      escapeHtml(formatMobileTabOptionLabel(tab)) +
    '</option>';
  const groups: string[] = [];
  if (roleTabs.length > 0) {
    groups.push('<optgroup label="Roles">' + roleTabs.map(renderOpt).join('') + '</optgroup>');
  }
  DIVISION_ORDER.forEach(division => {
    const divTabs = teamTabs.filter(t => t.division === division);
    if (divTabs.length === 0) return;
    groups.push(
      '<optgroup label="' + escapeHtml(DIVISION_LABELS[division] + ' (' + divTabs.length + ')') + '">' +
        divTabs.map(renderOpt).join('') +
      '</optgroup>'
    );
  });
  if (trailingTabs.length > 0) {
    groups.push('<optgroup label="Other">' + trailingTabs.map(renderOpt).join('') + '</optgroup>');
  }
  return (
    '<div class="perm-role-mobile-picker">' +
      '<label class="perm-role-mobile-label" for="permRoleMobileSelect">View</label>' +
      '<select id="permRoleMobileSelect" class="select perm-role-mobile-select" aria-label="Filter permissions by role or team">' +
        groups.join('') +
      '</select>' +
    '</div>'
  );
}

function renderSplitUsersTablesHtml(
  groupUsers: Array<Record<string, any>>,
  firstColLabel: string,
  activeHeading: string,
  renderGroupTableHtml: (rows: Array<Record<string, any>>, firstColLabel: string) => string
): string {
  const pending = groupUsers.filter(isPendingPermissionsUser);
  const active = groupUsers.filter(u => !isPendingPermissionsUser(u));

  if (pending.length === 0) {
    return renderGroupTableHtml(active, firstColLabel);
  }
  if (active.length === 0) {
    return (
      '<div>' +
        '<div class="perm-subgroup-hdr">Pending Approvals &amp; Invites (' + pending.length + ')</div>' +
        renderGroupTableHtml(pending, firstColLabel) +
      '</div>'
    );
  }
  return (
    '<div class="perm-role-panel-stack">' +
      '<div>' +
        '<div class="perm-subgroup-hdr">' + escapeHtml(activeHeading) + ' (' + active.length + ')</div>' +
        renderGroupTableHtml(active, firstColLabel) +
      '</div>' +
      '<div>' +
        '<div class="perm-subgroup-hdr">Pending Approvals &amp; Invites (' + pending.length + ')</div>' +
        renderGroupTableHtml(pending, firstColLabel) +
      '</div>' +
    '</div>'
  );
}

function formatTeamPlayersMeta(users: Array<Record<string, any>>): string {
  const pendingCount = users.filter(isPendingPermissionsUser).length;
  const activeCount = users.length - pendingCount;
  if (pendingCount > 0 && activeCount > 0) {
    return activeCount + ' active &middot; ' + pendingCount + ' pending';
  }
  if (pendingCount > 0) {
    return pendingCount + ' pending';
  }
  return activeCount + ' player' + (activeCount === 1 ? '' : 's');
}

function renderTeamPanelHeaderHtml(tab: PermissionsTabDefinition): string {
  if (tab.kind !== 'team-players' && tab.kind !== 'unassigned-players') return '';
  const swatchHtml = tab.swatchColor
    ? '<span class="perm-team-panel-swatch" style="background:' + escapeHtml(tab.swatchColor) + ';" aria-hidden="true"></span>'
    : '';
  const metaParts: string[] = [];
  if (tab.kind === 'team-players') {
    if (tab.division) metaParts.push('<span class="perm-team-panel-scope">' + escapeHtml(DIVISION_LABELS[tab.division]) + '</span>');
    if (tab.ageGroup) metaParts.push('<span class="perm-team-panel-scope">' + escapeHtml(tab.ageGroup) + '</span>');
    if (tab.teamCode) metaParts.push('<span class="perm-team-panel-code">' + escapeHtml(tab.teamCode) + '</span>');
    metaParts.push('<span class="perm-team-panel-meta">' + formatTeamPlayersMeta(tab.users) + '</span>');
  } else {
    metaParts.push('<span class="perm-team-panel-scope">No team assigned</span>');
  }
  const sep = '<span class="perm-team-panel-sep" aria-hidden="true">&middot;</span>';
  const actionsHtml =
    tab.kind === 'team-players'
      ? '<div class="perm-team-panel-actions">' +
          '<label class="settings-team-cal-toggle' + (tab.isCalendarVisible ? ' is-on' : '') + '" title="Show or hide on Calendar">' +
            '<input type="checkbox" class="perm-panel-cal-cb" data-team="' + escapeHtml(tab.label) + '"' + (tab.isCalendarVisible ? ' checked' : '') + '>' +
            '<span>' + (tab.isCalendarVisible ? 'Calendar' : 'Hidden') + '</span>' +
          '</label>' +
          '<button type="button" class="btn btn-outline btn-sm perm-panel-edit-team-btn" data-team="' + escapeHtml(tab.label) + '">Edit team</button>' +
        '</div>'
      : '<span class="perm-team-panel-meta">' + formatTeamPlayersMeta(tab.users) + '</span>';

  return (
    '<div class="perm-team-panel-header">' +
      '<div class="perm-team-panel-title-wrap">' +
        swatchHtml +
        '<span class="perm-team-panel-name">' + escapeHtml(tab.label) + '</span>' +
        sep + metaParts.join(sep) +
      '</div>' +
      actionsHtml +
    '</div>'
  );
}

export function renderRoleTabPanelHtml(params: {
  tab: PermissionsTabDefinition;
  tabIndex: number;
  renderGroupTableHtml: (rows: Array<Record<string, any>>, firstColLabel: string) => string;
}): string {
  const { tab, tabIndex, renderGroupTableHtml } = params;
  const headerHtml = renderTeamPanelHeaderHtml(tab);
  let bodyHtml = '';

  if (tab.users.length === 0) {
    bodyHtml = '<div class="perm-role-empty">' + escapeHtml(tab.emptyLabel) + '</div>';
  } else if (tab.kind === 'suspended') {
    bodyHtml = renderGroupTableHtml(tab.users, tab.firstColumnLabel);
  } else {
    const activeHeading = tab.kind === 'role' ? 'Active' : 'Active Players';
    bodyHtml = renderSplitUsersTablesHtml(tab.users, tab.firstColumnLabel, activeHeading, renderGroupTableHtml);
  }

  return (
    '<div id="permRoleTabPanel" class="perm-role-panel" role="tabpanel" aria-labelledby="' +
    getActiveTabLabelledById(tab, tabIndex) +
    '">' +
      headerHtml +
      bodyHtml +
    '</div>'
  );
}
