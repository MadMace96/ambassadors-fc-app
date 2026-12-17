import { fastClone } from '../../core/perf.ts';
import {
  createClientMutationId,
  getSessionActorMeta,
  normalizeSessionPartsWithOrder,
  recordAppliedMutationId
} from '../../core/sessionSyncMerge.ts';
import { openCustomConfirmModal } from '../../core/uiFeedback.ts';
import { escapeHtml } from '../../shared/utils/text.ts';

export interface SessionRecoveryModalContext {
  getCurrentUser: () => Record<string, any> | null;
  getCurrentUserRole: () => string;
  getIsClubAdmin: () => boolean;
  getActiveTeamName: () => string;
  getSavedSessions: () => Array<Record<string, any>>;
  setSavedSessions: (next: Array<Record<string, any>>) => void;
  getArchivedSessions: () => Array<Record<string, any>>;
  setArchivedSessions: (next: Array<Record<string, any>>) => void;
  getDeletedSessionIds: () => Record<string, number>;
  getAppliedMutationIds: () => Record<string, number>;
  persistCurrentTeamState: (opts?: { immediate?: boolean }) => Promise<void> | void;
  renderCalendar: () => void;
  updateWorkspaceBadges: () => void;
  showToast: (msg: string) => void;
}

function canRestoreDeletedSessions(role: string): boolean {
  return role !== 'Player' && role !== 'Team Manager';
}

function canPurgeArchivedSessions(role: string, isClubAdmin: boolean): boolean {
  return Boolean(isClubAdmin || role === 'Club Admin' || role === 'Head Coach');
}

export function updateArchivedSessionsBadge(ctx: Pick<SessionRecoveryModalContext, 'getCurrentUserRole' | 'getArchivedSessions'>): void {
  if (typeof document === 'undefined') return;
  const openBtn = document.getElementById('openArchivedSessionsModalBtn');
  const countBadge = document.getElementById('archivedSessionsCountBadge');
  if (!openBtn) return;
  const role = ctx.getCurrentUserRole();
  if (!canRestoreDeletedSessions(role)) {
    openBtn.style.display = 'none';
    return;
  }
  const count = (ctx.getArchivedSessions() || []).length;
  openBtn.style.display = 'inline-flex';
  if (countBadge) {
    countBadge.textContent = String(count);
    countBadge.style.display = count > 0 ? 'inline-flex' : 'none';
  }
}

export function renderArchivedSessionsList(ctx: SessionRecoveryModalContext): void {
  const listEl = document.getElementById('archivedSessionsList');
  if (!listEl) return;
  const archived = [...(ctx.getArchivedSessions() || [])].sort(
    (a, b) => Number(b.deletedAt || b.updatedAt || 0) - Number(a.deletedAt || a.updatedAt || 0)
  );
  if (archived.length === 0) {
    listEl.innerHTML =
      '<div class="archived-empty-state">' +
        '<strong>No deleted sessions</strong>' +
        '<span>Deleted training sessions for ' + escapeHtml(ctx.getActiveTeamName() || 'this team') + ' appear here for recovery.</span>' +
      '</div>';
    return;
  }
  const allowPurge = canPurgeArchivedSessions(ctx.getCurrentUserRole(), ctx.getIsClubAdmin());
  listEl.innerHTML = archived
    .map(s => {
      const sid = String(s.id || s.sessionId || '');
      const creator = String(s.createdByName || s.coach || 'Coaching Staff').trim();
      const deletedWhen = s.deletedAt ? new Date(Number(s.deletedAt)).toLocaleString() : 'Recently';
      const deletedBy = String(s.deletedByUserId || '').trim();
      return (
        '<div class="archived-session-card" data-arch-id="' + escapeHtml(sid) + '">' +
          '<div class="archived-session-info">' +
            '<div class="archived-session-title">' + escapeHtml(s.title || 'Training Session') + '</div>' +
            '<div class="archived-session-meta">' +
              '<span><strong>Date:</strong> ' + escapeHtml(s.date || 'Unscheduled') + (s.time ? ' • ' + escapeHtml(s.time) : '') + '</span>' +
              '<span><strong>Creator:</strong> ' + escapeHtml(creator) + '</span>' +
              '<span><strong>Deleted:</strong> ' + escapeHtml(deletedWhen) + (deletedBy ? ' by ' + escapeHtml(deletedBy) : '') + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="archived-session-actions">' +
            '<button type="button" class="btn btn-emerald btn-sm restore-archived-sess-btn" data-arch-id="' + escapeHtml(sid) + '">Restore</button>' +
            (allowPurge
              ? '<button type="button" class="btn btn-outline btn-sm purge-archived-sess-btn" data-arch-id="' + escapeHtml(sid) + '" style="color:#991b1b;border-color:#fca5a5;">Delete Forever</button>'
              : '') +
          '</div>' +
        '</div>'
      );
    })
    .join('');

  listEl.querySelectorAll('.restore-archived-sess-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = async () => {
      const sid = (node as HTMLElement).getAttribute('data-arch-id') || '';
      const list = ctx.getArchivedSessions() || [];
      const target = list.find(item => item && String(item.id || item.sessionId) === sid);
      if (!target) return;

      const nowTs = Date.now();
      const actor = getSessionActorMeta(ctx.getCurrentUser());
      const mutId = createClientMutationId('restore');
      recordAppliedMutationId(ctx.getAppliedMutationIds(), mutId, nowTs);
      delete ctx.getDeletedSessionIds()[sid];

      const restored = fastClone(target);
      restored.status = 'active';
      delete restored.deletedAt;
      delete restored.deletedByUserId;
      restored.version = Math.max(1, Number(restored.version || 1)) + 1;
      restored.updatedAt = nowTs;
      restored.lastEditedAt = nowTs;
      restored.lastEditedByUserId = actor.userId;
      restored.lastEditedByDeviceId = actor.deviceId;
      restored.clientMutationId = mutId;
      restored.parts = normalizeSessionPartsWithOrder(restored.parts || [], actor, nowTs);

      const nextSaved = [...(ctx.getSavedSessions() || [])];
      const existingIdx = nextSaved.findIndex(s => s && String(s.id) === sid);
      if (existingIdx >= 0) nextSaved[existingIdx] = restored;
      else nextSaved.push(restored);
      ctx.setSavedSessions(nextSaved);
      ctx.setArchivedSessions(list.filter(item => item && String(item.id || item.sessionId) !== sid));

      await ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderCalendar();
      ctx.updateWorkspaceBadges();
      updateArchivedSessionsBadge(ctx);
      renderArchivedSessionsList(ctx);
      ctx.showToast('Restored "' + (restored.title || 'Session') + '" to Calendar!');
    };
  });

  listEl.querySelectorAll('.purge-archived-sess-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => {
      const sid = (node as HTMLElement).getAttribute('data-arch-id') || '';
      const list = ctx.getArchivedSessions() || [];
      const target = list.find(item => item && String(item.id || item.sessionId) === sid);
      if (!target) return;
      openCustomConfirmModal({
        title: 'Permanently Delete Session?',
        message: 'Permanently delete "' + (target.title || 'Training Session') + '"? This cannot be undone.',
        confirmLabel: 'Delete Permanently',
        confirmBtnClass: 'btn btn-danger btn-sm',
        onConfirm: async () => {
          ctx.getDeletedSessionIds()[sid] = Date.now();
          ctx.setArchivedSessions((ctx.getArchivedSessions() || []).filter(item => item && String(item.id || item.sessionId) !== sid));
          await ctx.persistCurrentTeamState({ immediate: true });
          updateArchivedSessionsBadge(ctx);
          renderArchivedSessionsList(ctx);
          ctx.showToast('Permanently deleted "' + (target.title || 'Session') + '".');
        }
      });
    };
  });
}

export function initSessionRecoveryModal(ctx: SessionRecoveryModalContext): {
  closeArchivedSessionsModal: () => void;
} {
  const modal = document.getElementById('archivedSessionsModal');
  const openBtn = document.getElementById('openArchivedSessionsModalBtn');
  const closeBtn = document.getElementById('closeArchivedSessionsModalBtn');
  const doneBtn = document.getElementById('doneArchivedSessionsModalBtn');

  const closeArchivedSessionsModal = () => {
    if (modal) modal.classList.remove('open');
  };

  const openModal = () => {
    if (!canRestoreDeletedSessions(ctx.getCurrentUserRole())) {
      ctx.showToast('Only coaches and admins can restore deleted sessions.');
      return;
    }
    renderArchivedSessionsList(ctx);
    if (modal) modal.classList.add('open');
  };

  if (openBtn) openBtn.onclick = openModal;
  if (closeBtn) closeBtn.onclick = closeArchivedSessionsModal;
  if (doneBtn) doneBtn.onclick = closeArchivedSessionsModal;
  if (modal) {
    modal.onclick = e => {
      if (e.target === modal) closeArchivedSessionsModal();
    };
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('afc:calendar-rendered', () => updateArchivedSessionsBadge(ctx));
  }
  updateArchivedSessionsBadge(ctx);
  return { closeArchivedSessionsModal };
}
