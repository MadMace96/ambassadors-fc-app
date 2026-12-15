import type { SessionPart } from '../../shared/contracts.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { buildMergedUsersDirectory } from '../auth/permissions.ts';

export interface AssignableCoachOption {
  name: string;
  role: string;
  isActiveTeam: boolean;
}

export interface CoachAssignmentContextSource {
  clubTeamsRegistry?: Array<Record<string, any>>;
  coachInvitesRegistry?: Array<Record<string, any>>;
  userAccessRegistry?: Record<string, any>;
  clubSecuritySettings?: Record<string, any>;
  activeTeamName?: string;
  currentUser?: Record<string, any> | null;
  currentUserRole?: string;
}

const ASSIGNABLE_STAFF_ROLES = new Set(['Head Coach', 'Assistant Coach', 'Club Admin']);

function getRoleSortRank(role: string): number {
  if (role === 'Head Coach') return 0;
  if (role === 'Assistant Coach') return 1;
  if (role === 'Club Admin') return 2;
  return 3;
}

export function formatShortCoachRole(role: string): string {
  if (role === 'Assistant Coach') return 'Asst. Coach';
  if (role === 'Head Coach') return 'Head Coach';
  if (role === 'Club Admin') return 'Club Admin';
  return role || '';
}

export function normalizeAssignedCoaches(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  raw.forEach(item => {
    const clean = String(item || '').trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  });
  return out;
}

export function resolveAssignableCoachesForSession(
  src: CoachAssignmentContextSource
): AssignableCoachOption[] {
  const activeTeam = String(src.activeTeamName || '').trim();
  const directory = buildMergedUsersDirectory({
    clubTeamsRegistry: Array.isArray(src.clubTeamsRegistry) ? src.clubTeamsRegistry : [],
    coachInvitesRegistry: Array.isArray(src.coachInvitesRegistry) ? src.coachInvitesRegistry : [],
    userAccessRegistry: src.userAccessRegistry && typeof src.userAccessRegistry === 'object' ? src.userAccessRegistry : {},
    clubSecuritySettings:
      src.clubSecuritySettings && typeof src.clubSecuritySettings === 'object' ? src.clubSecuritySettings : {},
    adminViewModePrefs: { adminModeEnabled: false, coachTeams: null }
  });

  const byName = new Map<string, AssignableCoachOption>();
  const upsertCoach = (nameRaw: string, role: string, isActiveTeam: boolean) => {
    const cleanName = String(nameRaw || '').trim();
    if (!cleanName) return;
    const key = cleanName.toLowerCase();
    const existing = byName.get(key);
    if (!existing) {
      byName.set(key, { name: cleanName, role, isActiveTeam });
      return;
    }
    existing.isActiveTeam = existing.isActiveTeam || isActiveTeam;
    if (getRoleSortRank(role) < getRoleSortRank(existing.role)) {
      existing.role = role;
    }
  };

  directory.forEach(entry => {
    const role = String(entry.role || '');
    const status = String(entry.approvalStatus || 'approved');
    if (!ASSIGNABLE_STAFF_ROLES.has(role) || status === 'denied') return;
    const teams = Array.isArray(entry.teams) ? entry.teams.map((t: unknown) => String(t || '').trim()) : [];
    const onActiveTeam =
      !activeTeam ||
      role === 'Club Admin' ||
      teams.includes('ALL_TEAMS') ||
      teams.includes(activeTeam);
    upsertCoach(String(entry.name || entry.email || ''), role, onActiveTeam);
  });

  if (typeof document !== 'undefined') {
    const sessionCoachInput = document.getElementById('sessionCoachInput') as HTMLInputElement | null;
    const leadVal = String(sessionCoachInput?.value || '').trim();
    if (leadVal && !/^\s*coach\s*$/i.test(leadVal)) {
      upsertCoach(leadVal, 'Head Coach', true);
    }
  }

  const u = src.currentUser;
  const curRole = String(src.currentUserRole || '');
  if (u && (ASSIGNABLE_STAFF_ROLES.has(curRole) || !curRole)) {
    const curName = String(u.displayName || u.name || '').trim();
    if (curName) upsertCoach(curName, ASSIGNABLE_STAFF_ROLES.has(curRole) ? curRole : 'Head Coach', true);
  }

  return Array.from(byName.values()).sort((a, b) => {
    if (a.isActiveTeam !== b.isActiveTeam) return a.isActiveTeam ? -1 : 1;
    const rDiff = getRoleSortRank(a.role) - getRoleSortRank(b.role);
    if (rDiff !== 0) return rDiff;
    return a.name.localeCompare(b.name);
  });
}

export function renderPartCoachAssignmentHtml(opts: {
  part: SessionPart & Record<string, any>;
  partIdx: number;
  isReadOnly: boolean;
  coaches: AssignableCoachOption[];
}): string {
  const { part, partIdx, isReadOnly, coaches } = opts;
  const assigned = normalizeAssignedCoaches(part.assignedCoaches);
  if (isReadOnly && assigned.length === 0) return '';

  const roleByName = new Map<string, string>();
  coaches.forEach(c => roleByName.set(c.name.toLowerCase(), formatShortCoachRole(c.role)));

  const assignedSet = new Set(assigned.map(n => n.toLowerCase()));
  const tagsHtml = assigned
    .map((coachName, cIdx) => {
      const roleHint = roleByName.get(coachName.toLowerCase()) || '';
      return (
        '<span class="part-coach-tag' +
        (isReadOnly ? ' is-readonly' : '') +
        '">' +
          '<span class="part-coach-tag-name">' + escapeHtml(coachName) + '</span>' +
          (roleHint ? '<span class="part-coach-tag-role">' + escapeHtml(roleHint) + '</span>' : '') +
          (!isReadOnly
            ? '<button type="button" class="part-coach-remove-btn no-clean-preview" data-part-idx="' +
              partIdx +
              '" data-coach-idx="' +
              cIdx +
              '" aria-label="Remove ' +
              escapeHtml(coachName) +
              '" title="Remove coach">&times;</button>'
            : '') +
        '</span>'
      );
    })
    .join('');

  if (isReadOnly) {
    return (
      '<div class="part-coach-assign-row is-readonly">' +
        '<span class="part-coach-assign-label">' + (assigned.length > 1 ? 'Coaches' : 'Coach') + '</span>' +
        '<div class="part-coach-tag-list">' + tagsHtml + '</div>' +
      '</div>'
    );
  }

  const unassignedTeam = coaches.filter(c => c.isActiveTeam && !assignedSet.has(c.name.toLowerCase()));

  const buildOpts = (list: AssignableCoachOption[]) =>
    list
      .map(c => {
        const shortRole = formatShortCoachRole(c.role);
        return (
          '<option value="' +
          escapeHtml(c.name) +
          '">' +
          escapeHtml(c.name + (shortRole ? ' (' + shortRole + ')' : '')) +
          '</option>'
        );
      })
      .join('');

  return (
    '<div class="part-coach-assign-row' +
    (assigned.length === 0 ? ' no-clean-preview' : '') +
    '">' +
      (tagsHtml ? '<div class="part-coach-tag-list">' + tagsHtml + '</div>' : '') +
      '<div class="part-coach-picker-wrap no-clean-preview">' +
        '<select class="select part-coach-add-select" data-part-idx="' +
        partIdx +
        '" aria-label="Assign Coach">' +
          '<option value="">Assign Coach</option>' +
          buildOpts(unassignedTeam) +
        '</select>' +
        '<div class="part-coach-write-group">' +
          '<input type="text" class="input part-coach-custom-input" data-part-idx="' +
          partIdx +
          '" placeholder="Type coach name(s)..." aria-label="Write in coach or coaches">' +
          '<button type="button" class="btn btn-outline btn-sm part-coach-custom-add-btn" data-part-idx="' +
          partIdx +
          '">Add</button>' +
        '</div>' +
      '</div>' +
    '</div>'
  );
}

export function bindPartCoachAssignmentEvents(
  container: HTMLElement,
  parts: Array<SessionPart & Record<string, any>>,
  callbacks: {
    markSessionDirty: (dirty: boolean) => void;
    renderSessionParts: () => void;
  }
): void {
  const addCoachesToPart = (partObj: SessionPart & Record<string, any>, coachNames: string[]) => {
    const next = normalizeAssignedCoaches([...(partObj.assignedCoaches || []), ...coachNames]);
    partObj.assignedCoaches = next;
    callbacks.markSessionDirty(true);
    callbacks.renderSessionParts();
  };

  const commitWriteInInput = (inp: HTMLInputElement | null, partObj: (SessionPart & Record<string, any>) | undefined) => {
    if (!inp || !partObj) return;
    const raw = String(inp.value || '').trim();
    if (!raw) return;
    const names = raw
      .split(/[,;]+/)
      .map(s => s.trim())
      .filter(Boolean);
    inp.value = '';
    if (names.length > 0) {
      addCoachesToPart(partObj, names);
    }
  };

  container.querySelectorAll('.part-coach-add-select').forEach(node => {
    const sel = node as HTMLSelectElement;
    sel.onchange = () => {
      const pIdx = parseInt(sel.getAttribute('data-part-idx') || '-1', 10);
      const partObj = parts[pIdx];
      const val = String(sel.value || '').trim();
      sel.value = '';
      if (!partObj || !val) return;
      addCoachesToPart(partObj, [val]);
    };
  });

  container.querySelectorAll('.part-coach-custom-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const pIdx = parseInt(inp.getAttribute('data-part-idx') || '-1', 10);
        commitWriteInInput(inp, parts[pIdx]);
      }
    };
    inp.onblur = () => {
      const pIdx = parseInt(inp.getAttribute('data-part-idx') || '-1', 10);
      commitWriteInInput(inp, parts[pIdx]);
    };
  });

  container.querySelectorAll('.part-coach-custom-add-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onmousedown = e => {
      e.preventDefault();
    };
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const inp = container.querySelector(
        '.part-coach-custom-input[data-part-idx="' + pIdx + '"]'
      ) as HTMLInputElement | null;
      commitWriteInInput(inp, parts[pIdx]);
    };
  });

  container.querySelectorAll('.part-coach-remove-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const cIdx = parseInt(btn.getAttribute('data-coach-idx') || '-1', 10);
      const partObj = parts[pIdx];
      if (!partObj || cIdx < 0) return;
      const list = normalizeAssignedCoaches(partObj.assignedCoaches);
      if (cIdx >= list.length) return;
      list.splice(cIdx, 1);
      partObj.assignedCoaches = list;
      callbacks.markSessionDirty(true);
      callbacks.renderSessionParts();
    };
  });
}
