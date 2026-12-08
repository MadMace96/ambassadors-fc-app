import type { ClubActivityNotification, ClubNotificationKind } from '../../shared/contracts.ts';
import { escapeHtml } from '../../shared/utils/text.ts';

export const CLUB_NOTIFICATIONS_STORAGE_KEY = 'afc_club_notifications';
const MAX_CLUB_NOTIFICATIONS = 60;

export function getNotificationsReadStorageKey(email: string): string {
  const clean = String(email || 'guest').trim().toLowerCase() || 'guest';
  return 'afc_notifications_read_' + clean;
}

export function loadReadNotificationsState(email: string): { readIds: Record<string, number>; readAllBeforeTs: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(getNotificationsReadStorageKey(email)) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        readIds: raw.readIds && typeof raw.readIds === 'object' ? raw.readIds : {},
        readAllBeforeTs: Number(raw.readAllBeforeTs || 0)
      };
    }
  } catch {
    /* ignore */
  }
  return { readIds: {}, readAllBeforeTs: 0 };
}

export function saveReadNotificationsState(
  email: string,
  stateObj: { readIds: Record<string, number>; readAllBeforeTs: number }
): void {
  try {
    localStorage.setItem(getNotificationsReadStorageKey(email), JSON.stringify(stateObj));
  } catch {
    /* ignore */
  }
}

export function isNotificationUnread(
  notif: ClubActivityNotification,
  userEmail: string,
  readState?: { readIds: Record<string, number>; readAllBeforeTs: number }
): boolean {
  const cleanEmail = String(userEmail || '').trim().toLowerCase();
  if (cleanEmail && String(notif.actorEmail || '').trim().toLowerCase() === cleanEmail) {
    // If read state explicitly marks it read (always true when created by current user), treat as read
  }
  const rs = readState || loadReadNotificationsState(cleanEmail);
  if (rs.readIds && rs.readIds[notif.id]) return false;
  if (rs.readAllBeforeTs > 0 && Number(notif.createdAt || 0) <= rs.readAllBeforeTs) return false;
  return true;
}

export function markNotificationReadForUser(email: string, notificationId: string): void {
  if (!notificationId) return;
  const rs = loadReadNotificationsState(email);
  rs.readIds[notificationId] = Date.now();
  saveReadNotificationsState(email, rs);
}

export function markAllRelevantNotificationsReadForUser(
  email: string,
  notifications: ClubActivityNotification[]
): void {
  const rs = loadReadNotificationsState(email);
  const nowTs = Date.now();
  notifications.forEach(n => {
    if (n && n.id) rs.readIds[n.id] = nowTs;
  });
  rs.readAllBeforeTs = Math.max(rs.readAllBeforeTs || 0, nowTs);
  saveReadNotificationsState(email, rs);
}

export function saveClubNotificationsLocal(list: ClubActivityNotification[]): void {
  try {
    localStorage.setItem(CLUB_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_CLUB_NOTIFICATIONS)));
  } catch {
    /* ignore */
  }
}

export function mergeClubNotificationsLists(
  localList: ClubActivityNotification[],
  incomingList: ClubActivityNotification[]
): { merged: ClubActivityNotification[]; newlyAdded: ClubActivityNotification[] } {
  const byId = new Map<string, ClubActivityNotification>();
  const localIds = new Set<string>();
  (Array.isArray(localList) ? localList : []).forEach(n => {
    if (n && n.id) {
      byId.set(n.id, n);
      localIds.add(n.id);
    }
  });
  const newlyAdded: ClubActivityNotification[] = [];
  (Array.isArray(incomingList) ? incomingList : []).forEach(n => {
    if (!n || !n.id) return;
    const prev = byId.get(n.id);
    if (!prev) {
      byId.set(n.id, n);
      if (!localIds.has(n.id)) newlyAdded.push(n);
    } else if (Number(n.createdAt || 0) > Number(prev.createdAt || 0)) {
      byId.set(n.id, n);
    }
  });
  const merged = Array.from(byId.values())
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, MAX_CLUB_NOTIFICATIONS);
  return { merged, newlyAdded };
}

export function getRelevantClubNotifications(
  allNotifications: ClubActivityNotification[],
  userTeams: string[],
  isClubAdmin: boolean,
  userRole?: string
): ClubActivityNotification[] {
  const allowedTeams = new Set((Array.isArray(userTeams) ? userTeams : []).map(t => String(t || '').trim().toLowerCase()));
  const effectiveRole = String(userRole || (isClubAdmin ? 'Club Admin' : '')).trim();
  return (Array.isArray(allNotifications) ? allNotifications : [])
    .filter(n => {
      if (!n || !n.id) return false;
      const teamOk = isClubAdmin || !String(n.teamName || '').trim() || allowedTeams.has(String(n.teamName || '').trim().toLowerCase());
      if (!teamOk) return false;
      if (Array.isArray(n.targetRoles) && n.targetRoles.length > 0 && effectiveRole) {
        if (!n.targetRoles.includes(effectiveRole)) {
          return Boolean(isClubAdmin && n.targetRoles.includes('Club Admin'));
        }
      }
      return true;
    })
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export function formatNotificationRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Number(ts || 0)) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return diffMin + 'm ago';
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return diffHr + 'h ago';
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return diffDay + 'd ago';
  try {
    return new Date(ts).toLocaleDateString();
  } catch {
    return '';
  }
}

export function getNotificationKindLabel(kind: ClubNotificationKind): { badgeClass: string; label: string } {
  if (kind === 'session_plan_posted') {
    return { badgeClass: 'badge-emerald', label: 'Session Plan' };
  }
  if (kind === 'game_scheduled') {
    return { badgeClass: 'badge-amber', label: 'Game Scheduled' };
  }
  if (kind === 'drill_comment_added') {
    return { badgeClass: 'badge-amber', label: 'Drill Note' };
  }
  if (kind === 'player_goals_updated') {
    return { badgeClass: 'badge-emerald', label: 'Player Goals' };
  }
  return { badgeClass: 'badge-navy', label: 'New Training' };
}

export function fireBrowserNotificationPopup(notif: ClubActivityNotification): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const meta = getNotificationKindLabel(notif.kind);
    const title = meta.label + (notif.teamName ? ' • ' + notif.teamName : '');
    const n = new Notification(title, {
      body: notif.title || 'New update in Ambassadors FC',
      tag: notif.id
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        /* ignore */
      }
      n.close();
    };
  } catch {
    /* ignore */
  }
}

export interface NotificationsModalContext {
  getCurrentUser: () => Record<string, any> | null;
  getCurrentUserRole?: () => string;
  getIsClubAdmin: () => boolean;
  getUserTeams: () => string[];
  getActiveTeamName: () => string;
  getClubNotifications: () => ClubActivityNotification[];
  getSavedSessions: () => Array<Record<string, any>>;
  getSavedGames: () => Array<Record<string, any>>;
  getRosterPlayers?: () => Array<Record<string, any>>;
  persistCurrentTeamState: (opts?: Record<string, any>) => void;
  loadTeamStateFromStorage: (teamName: string) => void;
  loadSessionIntoBuilder: (sess: Record<string, any>) => void;
  loadGameIntoPlanner: (game: Record<string, any>) => void;
  openPlayerProfileByIdx?: (idx: number, initialTab?: string) => void;
  openDrillLibraryWithFilter?: (searchTerm: string) => void;
  switchTab: (tabKey: string) => void;
  renderCalendar: () => void;
  showToast: (msg: string) => void;
}

export function updateNotificationsBadgeView(
  allNotifications: ClubActivityNotification[],
  userTeams: string[],
  isClubAdmin: boolean,
  userEmail: string,
  userRole?: string
): void {
  const badgeEl = document.getElementById('navNotificationCountBadge');
  const navBtn = document.getElementById('navNotificationsBtn');
  if (!badgeEl && !navBtn) return;
  const relevant = getRelevantClubNotifications(allNotifications, userTeams, isClubAdmin, userRole);
  const rs = loadReadNotificationsState(userEmail);
  const unreadCount = relevant.filter(n => isNotificationUnread(n, userEmail, rs)).length;
  if (badgeEl) {
    if (unreadCount > 0) {
      badgeEl.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
      badgeEl.style.display = 'inline-flex';
    } else {
      badgeEl.textContent = '0';
      badgeEl.style.display = 'none';
    }
  }
  if (navBtn) {
    navBtn.setAttribute('aria-label', 'Activity Alerts (' + unreadCount + ' unread)');
  }
}

export function initNotificationsModalController(ctx: NotificationsModalContext): {
  closeNotificationsModal: () => void;
  renderNotificationsList: () => void;
} {
  const modal = document.getElementById('notificationsModal');
  const triggerBtn = document.getElementById('navNotificationsBtn');
  const closeXBtn = document.getElementById('closeNotificationsModalBtn');
  const doneBtn = document.getElementById('doneNotificationsModalBtn');
  const markAllBtn = document.getElementById('markAllNotificationsReadBtn');
  const desktopAlertsBtn = document.getElementById('enableDesktopAlertsBtn') as HTMLButtonElement | null;
  const listEl = document.getElementById('notificationsListContainer');
  const filterWrap = document.getElementById('notificationsKindFilterWrap');
  let activeFilter: 'ALL' | ClubNotificationKind = 'ALL';

  const closeNotificationsModal = () => {
    if (modal) modal.classList.remove('open');
  };

  const getEmail = () => String((ctx.getCurrentUser() && ctx.getCurrentUser()!.email) || '').trim().toLowerCase();
  const getRole = () => (typeof ctx.getCurrentUserRole === 'function' ? ctx.getCurrentUserRole() : '');

  const syncDesktopAlertsButton = () => {
    if (!desktopAlertsBtn) return;
    if (typeof window === 'undefined' || !('Notification' in window)) {
      desktopAlertsBtn.style.display = 'none';
      return;
    }
    desktopAlertsBtn.style.display = 'inline-flex';
    const perm = Notification.permission;
    if (perm === 'granted') {
      desktopAlertsBtn.textContent = '✓ Pop-Ups On';
      desktopAlertsBtn.className = 'btn btn-emerald btn-sm';
    } else if (perm === 'denied') {
      desktopAlertsBtn.textContent = 'Pop-Ups Blocked';
      desktopAlertsBtn.className = 'btn btn-outline btn-sm';
    } else {
      desktopAlertsBtn.textContent = '🔔 Enable Pop-Ups';
      desktopAlertsBtn.className = 'btn btn-outline btn-sm';
    }
  };

  const renderNotificationsList = () => {
    syncDesktopAlertsButton();
    const email = getEmail();
    const role = getRole();
    const relevant = getRelevantClubNotifications(
      ctx.getClubNotifications(),
      ctx.getUserTeams(),
      ctx.getIsClubAdmin(),
      role
    );
    updateNotificationsBadgeView(ctx.getClubNotifications(), ctx.getUserTeams(), ctx.getIsClubAdmin(), email, role);

    if (filterWrap) {
      filterWrap.querySelectorAll('.notif-filter-btn').forEach(node => {
        const fKey = node.getAttribute('data-notif-filter') || 'ALL';
        const isActive = fKey === activeFilter;
        node.classList.toggle('btn-primary', isActive);
        node.classList.toggle('btn-outline', !isActive);
      });
    }

    if (!listEl) return;
    const filtered = activeFilter === 'ALL' ? relevant : relevant.filter(n => n.kind === activeFilter);
    if (filtered.length === 0) {
      listEl.innerHTML =
        '<div style="text-align:center;padding:28px 16px;color:#64748b;font-size:0.84rem;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:12px;">' +
          'No ' +
          (activeFilter === 'ALL' ? '' : getNotificationKindLabel(activeFilter).label.toLowerCase() + ' ') +
          'alerts for your team(s) yet. New trainings, session plans, scheduled games, and coaching notes will appear here automatically.' +
        '</div>';
      return;
    }

    const rs = loadReadNotificationsState(email);
    listEl.innerHTML = filtered
      .map(n => {
        const unread = isNotificationUnread(n, email, rs);
        const meta = getNotificationKindLabel(n.kind);
        const actionLabel =
          n.kind === 'game_scheduled'
            ? 'Open Game Day'
            : n.kind === 'session_plan_posted'
              ? 'Open Session Plan'
              : n.kind === 'drill_comment_added' || n.entityType === 'drill'
                ? 'Open Drill Library'
                : n.kind === 'player_goals_updated' || n.entityType === 'player'
                  ? 'Open Player Profile'
                  : 'View on Calendar';
        return (
          '<div class="notif-item-card" data-notif-id="' + escapeHtml(n.id) + '" style="border:1px solid ' + (unread ? '#93c5fd' : '#e2e8f0') + ';background:' + (unread ? '#eff6ff' : '#ffffff') + ';border-radius:11px;padding:10px 12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">' +
            '<div style="flex:1;min-width:210px;">' +
              '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:4px;">' +
                (unread ? '<span style="width:8px;height:8px;border-radius:50%;background:#2563eb;display:inline-block;" title="Unread"></span>' : '') +
                '<span class="badge ' + meta.badgeClass + '">' + escapeHtml(meta.label) + '</span>' +
                (n.teamName ? '<span class="badge badge-outline" style="background:#f8fafc;color:#334155;border:1px solid #cbd5e1;">' + escapeHtml(n.teamName) + '</span>' : '') +
                '<span style="font-size:0.7rem;font-weight:700;color:#64748b;margin-left:auto;">' + escapeHtml(formatNotificationRelativeTime(n.createdAt)) + '</span>' +
              '</div>' +
              '<div style="font-size:0.9rem;font-weight:900;color:#0A2647;">' + escapeHtml(n.title || 'Team Update') + '</div>' +
              '<div style="font-size:0.75rem;color:#475569;margin-top:2px;">' +
                escapeHtml(n.eventDate || '') +
                (n.eventTime ? ' &bull; ' + escapeHtml(n.eventTime) : '') +
                (n.location ? ' &bull; ' + escapeHtml(n.location) : '') +
                (n.actorName ? ' &bull; Posted by ' + escapeHtml(n.actorName) : '') +
              '</div>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:6px;">' +
              '<button type="button" class="btn btn-primary btn-sm notif-open-entity-btn" data-notif-id="' + escapeHtml(n.id) + '">' + actionLabel + ' &rarr;</button>' +
            '</div>' +
          '</div>'
        );
      })
      .join('');

    listEl.querySelectorAll('.notif-open-entity-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const nid = btn.getAttribute('data-notif-id') || '';
        const target = ctx.getClubNotifications().find(x => x.id === nid);
        if (!target) return;
        markNotificationReadForUser(email, target.id);
        renderNotificationsList();
        closeNotificationsModal();

        if (target.teamName && target.teamName !== ctx.getActiveTeamName()) {
          ctx.persistCurrentTeamState();
          ctx.loadTeamStateFromStorage(target.teamName);
        }

        if (target.entityType === 'game') {
          const foundGame = ctx.getSavedGames().find(g => g.id === target.entityId);
          if (foundGame) {
            ctx.loadGameIntoPlanner(foundGame);
          } else {
            ctx.switchTab('gameday');
          }
          return;
        }

        if (target.entityType === 'drill' || target.kind === 'drill_comment_added') {
          const rawPrefix = String(target.title || '').split('—')[0].trim();
          if (typeof ctx.openDrillLibraryWithFilter === 'function') {
            ctx.openDrillLibraryWithFilter(rawPrefix);
          } else {
            ctx.switchTab('drills');
          }
          return;
        }

        if (target.entityType === 'player' || target.kind === 'player_goals_updated') {
          const players = typeof ctx.getRosterPlayers === 'function' ? ctx.getRosterPlayers() : [];
          const eId = String(target.entityId || '').trim().toLowerCase();
          const idx = players.findIndex(
            p =>
              p &&
              ((p.id && String(p.id).trim().toLowerCase() === eId) ||
                (p.name && String(p.name).trim().toLowerCase() === eId))
          );
          if (idx >= 0 && typeof ctx.openPlayerProfileByIdx === 'function') {
            ctx.openPlayerProfileByIdx(idx, 'idp');
          } else {
            ctx.switchTab('roster');
          }
          return;
        }

        const foundSess = ctx.getSavedSessions().find(s => s.id === target.entityId);
        if (foundSess && target.kind === 'session_plan_posted') {
          ctx.loadSessionIntoBuilder(foundSess);
        } else {
          ctx.renderCalendar();
          ctx.switchTab('calendar');
        }
      };
    });
  };

  if (triggerBtn && modal) {
    triggerBtn.onclick = () => {
      renderNotificationsList();
      modal.classList.add('open');
    };
  }
  if (desktopAlertsBtn) {
    desktopAlertsBtn.onclick = async () => {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        ctx.showToast('Desktop notifications are not supported on this browser.');
        return;
      }
      if (Notification.permission === 'granted') {
        ctx.showToast('Desktop alert pop-ups are already enabled.');
        return;
      }
      if (Notification.permission === 'denied') {
        ctx.showToast('Desktop alerts are blocked in browser site settings.');
        return;
      }
      try {
        const res = await Notification.requestPermission();
        syncDesktopAlertsButton();
        ctx.showToast(res === 'granted' ? 'Desktop alert pop-ups enabled!' : 'Desktop alert permission dismissed.');
      } catch {
        ctx.showToast('Unable to enable desktop notifications here.');
      }
    };
  }
  if (closeXBtn) closeXBtn.onclick = closeNotificationsModal;
  if (doneBtn) doneBtn.onclick = closeNotificationsModal;
  if (modal) {
    modal.addEventListener('click', e => {
      if (e.target === modal) closeNotificationsModal();
    });
  }
  if (markAllBtn) {
    markAllBtn.onclick = () => {
      const email = getEmail();
      const relevant = getRelevantClubNotifications(
        ctx.getClubNotifications(),
        ctx.getUserTeams(),
        ctx.getIsClubAdmin(),
        getRole()
      );
      markAllRelevantNotificationsReadForUser(email, relevant);
      renderNotificationsList();
      ctx.showToast('Marked all team alerts as read.');
    };
  }
  if (filterWrap) {
    filterWrap.querySelectorAll('.notif-filter-btn').forEach(node => {
      (node as HTMLElement).onclick = () => {
        activeFilter = (node.getAttribute('data-notif-filter') as 'ALL' | ClubNotificationKind) || 'ALL';
        renderNotificationsList();
      };
    });
  }

  return {
    closeNotificationsModal,
    renderNotificationsList
  };
}
