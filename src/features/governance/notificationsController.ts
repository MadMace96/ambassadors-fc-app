import type { ClubActivityNotification, ClubNotificationKind } from '../../shared/contracts.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import {
  deleteNotificationsForUser,
  doesNotificationMatchRecipient,
  isNotificationDeleted,
  isNotificationUnread,
  loadReadNotificationsState,
  markAllRelevantNotificationsReadForUser,
  markNotificationReadForUser
} from './notificationFilter.ts';
import { showLocalOsNotification, updatePhoneAlertsButtonUi } from './phonePushNotifications.ts';

export {
  deleteNotificationsForUser,
  getNotificationsReadStorageKey,
  isNotificationDeleted,
  isNotificationUnread,
  loadReadNotificationsState,
  markAllRelevantNotificationsReadForUser,
  markNotificationReadForUser,
  saveReadNotificationsState,
  type UserNotificationsReadState
} from './notificationFilter.ts';

export const CLUB_NOTIFICATIONS_STORAGE_KEY = 'afc_club_notifications';
const MAX_CLUB_NOTIFICATIONS = 60;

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
  userRole?: string,
  userEmail?: string,
  userLibraryAccess?: { drills?: boolean; videos?: boolean } | null,
  playerNames?: string[]
): ClubActivityNotification[] {
  return (Array.isArray(allNotifications) ? allNotifications : [])
    .filter(n =>
      doesNotificationMatchRecipient(n, {
        userTeams,
        isClubAdmin,
        userRole,
        userEmail,
        userLibraryAccess,
        playerNames
      })
    )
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
  if (kind === 'session_plan_posted') return { badgeClass: 'badge-emerald', label: 'Session Plan' };
  if (kind === 'game_scheduled') return { badgeClass: 'badge-amber', label: 'Game Scheduled' };
  if (kind === 'drill_comment_added') return { badgeClass: 'badge-amber', label: 'Player / Drill Note' };
  if (kind === 'player_goals_updated') return { badgeClass: 'badge-emerald', label: 'Player Goals' };
  if (kind === 'video_posted') return { badgeClass: 'badge-navy', label: 'New Video' };
  if (kind === 'drill_posted') return { badgeClass: 'badge-emerald', label: 'New Drill' };
  if (kind === 'player_review_added') return { badgeClass: 'badge-emerald', label: 'Profile Review' };
  if (kind === 'player_film_posted') return { badgeClass: 'badge-navy', label: 'New Player Film' };
  if (kind === 'video_watched') return { badgeClass: 'badge-emerald', label: 'Video Watched' };
  return { badgeClass: 'badge-navy', label: 'New Training' };
}

export function fireBrowserNotificationPopup(notif: ClubActivityNotification): void {
  const meta = getNotificationKindLabel(notif.kind);
  void showLocalOsNotification(notif, meta.label);
}

export interface NotificationsModalContext {
  getCurrentUser: () => Record<string, any> | null;
  getCurrentUserRole?: () => string;
  getIsClubAdmin: () => boolean;
  getUserTeams: () => string[];
  getUserLibraryAccess?: () => { drills: boolean; videos: boolean };
  getCurrentPlayerNames?: () => string[];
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
  openFilmSubTab?: (subtab: 'club' | 'team') => void;
  switchTab: (tabKey: string) => void;
  renderCalendar: () => void;
  showToast: (msg: string) => void;
}

export function updateNotificationsBadgeView(
  allNotifications: ClubActivityNotification[],
  userTeams: string[],
  isClubAdmin: boolean,
  userEmail: string,
  userRole?: string,
  userLibraryAccess?: { drills?: boolean; videos?: boolean } | null,
  playerNames?: string[]
): void {
  const navBtn = document.getElementById('navNotificationsBtn');
  const desktopBtn = document.getElementById('desktopNavInboxBtn');
  const badgeIds = ['navNotificationCountBadge', 'desktopNavInboxBadge'];
  const isBlocked = !String(userEmail || '').trim() || Boolean(navBtn && navBtn.style.display === 'none');
  const relevant = isBlocked
    ? []
    : getRelevantClubNotifications(allNotifications, userTeams, isClubAdmin, userRole, userEmail, userLibraryAccess, playerNames);
  const rs = loadReadNotificationsState(userEmail);
  const unreadCount = isBlocked
    ? 0
    : relevant.filter(n => !isNotificationDeleted(n, userEmail, rs) && isNotificationUnread(n, userEmail, rs)).length;
  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);
  badgeIds.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = unreadCount > 0 ? badgeText : '0';
    el.style.display = unreadCount > 0 ? 'inline-flex' : 'none';
  });
  [navBtn, desktopBtn].forEach(btn => {
    if (btn) btn.setAttribute('aria-label', 'Inbox (' + unreadCount + ' unread)');
  });
}

export function initNotificationsModalController(ctx: NotificationsModalContext): {
  renderNotificationsList: () => void;
} {
  const selectAllCheckbox = document.getElementById('inboxSelectAllCheckbox') as HTMLInputElement | null;
  const markAllBtn = document.getElementById('markAllNotificationsReadBtn');
  const deleteSelectedBtn = document.getElementById('deleteSelectedNotificationsBtn') as HTMLButtonElement | null;
  const listEl = document.getElementById('notificationsListContainer');
  const selectedIds = new Set<string>();
  let visibleIds: string[] = [];

  const getEmail = () => String((ctx.getCurrentUser() && ctx.getCurrentUser()!.email) || '').trim().toLowerCase();
  const getRole = () => (typeof ctx.getCurrentUserRole === 'function' ? ctx.getCurrentUserRole() : '');
  const getLib = () => (typeof ctx.getUserLibraryAccess === 'function' ? ctx.getUserLibraryAccess() : null);
  const getPlayers = () => (typeof ctx.getCurrentPlayerNames === 'function' ? ctx.getCurrentPlayerNames() : []);

  const syncSelectionControls = () => {
    const total = visibleIds.length;
    const checkedCount = visibleIds.filter(id => selectedIds.has(id)).length;
    const allChecked = total > 0 && checkedCount === total;
    if (selectAllCheckbox) {
      selectAllCheckbox.disabled = total === 0;
      selectAllCheckbox.checked = allChecked;
      selectAllCheckbox.indeterminate = !allChecked && checkedCount > 0;
    }
    if (deleteSelectedBtn) {
      deleteSelectedBtn.disabled = checkedCount === 0;
      deleteSelectedBtn.classList.toggle('is-danger-active', checkedCount > 0);
      if (checkedCount === 0) {
        deleteSelectedBtn.textContent = 'Delete';
      } else if (allChecked) {
        deleteSelectedBtn.textContent = 'Delete All';
      } else {
        deleteSelectedBtn.textContent = 'Delete (' + checkedCount + ')';
      }
    }
  };

  const openNotificationTarget = (target: ClubActivityNotification, email: string) => {
    markNotificationReadForUser(email, target.id);
    renderNotificationsList();
    if (target.teamName && target.teamName !== ctx.getActiveTeamName()) {
      ctx.persistCurrentTeamState();
      ctx.loadTeamStateFromStorage(target.teamName);
    }
    if (target.entityType === 'game') {
      const foundGame = ctx.getSavedGames().find(g => g.id === target.entityId);
      if (foundGame) ctx.loadGameIntoPlanner(foundGame);
      else ctx.switchTab('gameday');
      return;
    }
    if (target.entityType === 'video' || target.kind === 'video_posted') {
      if (typeof ctx.openFilmSubTab === 'function') ctx.openFilmSubTab('club');
      else ctx.switchTab('videos');
      return;
    }
    if (target.entityType === 'player_film') {
      if (typeof ctx.openFilmSubTab === 'function') ctx.openFilmSubTab('team');
      else ctx.switchTab('videos');
      return;
    }
    if (target.entityType === 'drill' || target.kind === 'drill_comment_added' || target.kind === 'drill_posted') {
      const rawPrefix = String(target.title || '').split('—')[0].trim();
      if (typeof ctx.openDrillLibraryWithFilter === 'function') ctx.openDrillLibraryWithFilter(target.kind === 'drill_posted' ? '' : rawPrefix);
      else ctx.switchTab('drills');
      return;
    }
    if (
      target.entityType === 'player' ||
      target.kind === 'player_goals_updated' ||
      target.kind === 'player_review_added' ||
      target.kind === 'player_film_posted' ||
      target.kind === 'video_watched'
    ) {
      const players = typeof ctx.getRosterPlayers === 'function' ? ctx.getRosterPlayers() : [];
      const eId = String(target.targetPlayerId || target.entityId || '').trim().toLowerCase();
      const pName = String(target.targetPlayerName || '').trim().toLowerCase();
      const idx = players.findIndex(
        p =>
          p &&
          ((p.id && String(p.id).trim().toLowerCase() === eId) ||
            (p.name && (String(p.name).trim().toLowerCase() === eId || (pName && String(p.name).trim().toLowerCase() === pName))))
      );
      const profileTab =
        target.kind === 'player_film_posted' || target.kind === 'video_watched'
          ? 'veo'
          : target.kind === 'player_review_added'
            ? (target.entityId === 'feedback' ? 'feedback' : 'reviews')
            : 'idp';
      if (idx >= 0 && typeof ctx.openPlayerProfileByIdx === 'function') ctx.openPlayerProfileByIdx(idx, profileTab);
      else if (target.kind === 'video_watched' && typeof ctx.openFilmSubTab === 'function') ctx.openFilmSubTab('team');
      else ctx.switchTab(getRole() === 'Team Manager' || getRole() === 'Player' ? 'calendar' : 'roster');
      return;
    }
    const foundSess = ctx.getSavedSessions().find(s => s.id === target.entityId);
    if (foundSess && target.kind === 'session_plan_posted') ctx.loadSessionIntoBuilder(foundSess);
    else {
      ctx.renderCalendar();
      ctx.switchTab('calendar');
    }
  };

  const renderNotificationsList = () => {
    updatePhoneAlertsButtonUi();
    const email = getEmail();
    const role = getRole();
    const lib = getLib();
    const pNames = getPlayers();
    const rs = loadReadNotificationsState(email);
    const visible = getRelevantClubNotifications(
      ctx.getClubNotifications(),
      ctx.getUserTeams(),
      ctx.getIsClubAdmin(),
      role,
      email,
      lib,
      pNames
    ).filter(n => !isNotificationDeleted(n, email, rs));
    updateNotificationsBadgeView(ctx.getClubNotifications(), ctx.getUserTeams(), ctx.getIsClubAdmin(), email, role, lib, pNames);

    visibleIds = visible.map(n => n.id);
    const validSet = new Set(visibleIds);
    Array.from(selectedIds).forEach(id => {
      if (!validSet.has(id)) selectedIds.delete(id);
    });
    syncSelectionControls();

    if (!listEl) return;
    if (visible.length === 0) {
      listEl.innerHTML =
        '<div class="inbox-empty-state">' +
          'Your inbox is clear. New videos, drills, session plans, player comments, reviews, and film will appear here automatically.' +
        '</div>';
      return;
    }

    listEl.innerHTML = visible
      .map(n => {
        const unread = isNotificationUnread(n, email, rs);
        const checked = selectedIds.has(n.id);
        const meta = getNotificationKindLabel(n.kind);
        return (
          '<div class="inbox-item-row' +
          (unread ? ' is-unread' : '') +
          (checked ? ' is-selected' : '') +
          '" data-notif-id="' + escapeHtml(n.id) + '">' +
            '<label class="inbox-row-check-wrap" title="Select alert">' +
              '<input type="checkbox" class="inbox-checkbox inbox-row-checkbox" data-notif-id="' + escapeHtml(n.id) + '"' +
              (checked ? ' checked' : '') + ' />' +
            '</label>' +
            '<div class="inbox-row-main" role="button" tabindex="0" data-notif-id="' + escapeHtml(n.id) + '">' +
              '<div class="inbox-row-top">' +
                (unread ? '<span class="inbox-unread-dot" title="Unread"></span>' : '') +
                '<span class="badge ' + meta.badgeClass + '">' + escapeHtml(meta.label) + '</span>' +
                (n.teamName ? '<span class="badge badge-outline inbox-team-badge">' + escapeHtml(n.teamName) + '</span>' : '') +
                '<span class="inbox-row-time">' + escapeHtml(formatNotificationRelativeTime(n.createdAt)) + '</span>' +
              '</div>' +
              '<div class="inbox-row-title">' + escapeHtml(n.title || 'Team Update') + '</div>' +
              '<div class="inbox-row-meta">' +
                escapeHtml(n.eventDate || '') +
                (n.eventTime ? ' &bull; ' + escapeHtml(n.eventTime) : '') +
                (n.location ? ' &bull; ' + escapeHtml(n.location) : '') +
                (n.actorName ? ' &bull; Posted by ' + escapeHtml(n.actorName) : '') +
              '</div>' +
            '</div>' +
            '<span class="inbox-row-chevron" aria-hidden="true">&#8250;</span>' +
          '</div>'
        );
      })
      .join('');

    listEl.querySelectorAll<HTMLInputElement>('.inbox-row-checkbox').forEach(cb => {
      cb.addEventListener('click', e => e.stopPropagation());
      cb.onchange = () => {
        const nid = cb.getAttribute('data-notif-id') || '';
        if (!nid) return;
        if (cb.checked) selectedIds.add(nid);
        else selectedIds.delete(nid);
        cb.closest('.inbox-item-row')?.classList.toggle('is-selected', cb.checked);
        syncSelectionControls();
      };
    });

    listEl.querySelectorAll<HTMLElement>('.inbox-row-main').forEach(rowEl => {
      const handleOpen = () => {
        const nid = rowEl.getAttribute('data-notif-id') || '';
        const target = ctx.getClubNotifications().find(x => x.id === nid);
        if (target) openNotificationTarget(target, email);
      };
      rowEl.onclick = handleOpen;
      rowEl.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleOpen();
        }
      };
    });
  };

  if (selectAllCheckbox) {
    selectAllCheckbox.onchange = () => {
      const shouldCheckAll = selectAllCheckbox.checked;
      selectedIds.clear();
      if (shouldCheckAll) {
        visibleIds.forEach(id => selectedIds.add(id));
      }
      if (listEl) {
        listEl.querySelectorAll<HTMLInputElement>('.inbox-row-checkbox').forEach(cb => {
          cb.checked = shouldCheckAll;
          cb.closest('.inbox-item-row')?.classList.toggle('is-selected', shouldCheckAll);
        });
      }
      syncSelectionControls();
    };
  }

  if (markAllBtn) {
    markAllBtn.onclick = () => {
      const email = getEmail();
      const rs = loadReadNotificationsState(email);
      const visible = getRelevantClubNotifications(
        ctx.getClubNotifications(),
        ctx.getUserTeams(),
        ctx.getIsClubAdmin(),
        getRole(),
        email,
        getLib(),
        getPlayers()
      ).filter(n => !isNotificationDeleted(n, email, rs));
      markAllRelevantNotificationsReadForUser(email, visible);
      renderNotificationsList();
      ctx.showToast('Marked all team alerts as read.');
    };
  }

  if (deleteSelectedBtn) {
    deleteSelectedBtn.onclick = () => {
      const toDelete = visibleIds.filter(id => selectedIds.has(id));
      if (toDelete.length === 0) return;
      const deletingAll = toDelete.length === visibleIds.length;
      deleteNotificationsForUser(getEmail(), toDelete);
      selectedIds.clear();
      renderNotificationsList();
      ctx.showToast(deletingAll ? 'Deleted all alerts from your inbox.' : 'Deleted ' + toDelete.length + ' alert' + (toDelete.length === 1 ? '' : 's') + '.');
    };
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('afc:render-inbox', () => {
      renderNotificationsList();
    });
    window.addEventListener('afc:open-notification', (evt: Event) => {
      const detail = (evt as CustomEvent).detail as Partial<ClubActivityNotification> | undefined;
      if (!detail || !ctx.getCurrentUser()) return;
      const found = detail.id ? ctx.getClubNotifications().find(x => x.id === detail.id) : null;
      const fallback: ClubActivityNotification = found || {
        id: String(detail.id || ''),
        kind: (detail.kind || 'training_scheduled') as ClubNotificationKind,
        teamName: String(detail.teamName || ''),
        entityId: String(detail.entityId || ''),
        entityType: (detail.entityType || 'session') as ClubActivityNotification['entityType'],
        title: String(detail.title || ''),
        eventDate: '',
        actorName: '',
        createdAt: Date.now()
      };
      openNotificationTarget(fallback, getEmail());
    });
  }

  return {
    renderNotificationsList
  };
}
