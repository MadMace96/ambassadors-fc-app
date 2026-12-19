import type { PublishNotificationInput } from '../../shared/contracts.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { notifyTargetedPlayer } from '../governance/notificationFilter.ts';
import {
  mountRichTextTextarea,
  renderRichTextDisplayHtml,
  richTextToPlainText,
  sanitizeRichTextHtml
} from '../session-builder/bulletEditor.ts';

import { renderPlayerMatchNotesHistoryHtml } from '../gameday/matchNotes.ts';
import { dedupePlayerFeedbackLog } from '../gameday/matchProfileSync.ts';
import { isCoachOnlyRole, renderPlayerSeasonMinutesTrackerHtml } from '../gameday/seasonPlayingTimeTracker.ts';

export interface PlayerLogsTabDeps {
  player: Record<string, any>;
  savedGames?: Array<Record<string, any>>;
  currentUser: Record<string, any> | null;
  currentUserRole?: string;
  activeTeamName?: string;
  userAccessRegistry?: Record<string, any>;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
  isReadOnlyForPlayer?: boolean;
  stats: {
    rate: number;
    present: number;
    excused: number;
    unexcused: number;
    total: number;
    history: Array<Record<string, any>>;
  };
  persistCurrentTeamState: (opts?: Record<string, any>) => unknown;
  renderRoster: () => void;
  openCustomPromptModal: (title: string, msg: string, defVal: string, onConfirm: (val: string) => void) => void;
  showToast: (msg: string) => void;
  reopenAttendanceTab: () => void;
}

export function bindAndRenderPlayerFeedbackAndAttendanceTabs(deps: PlayerLogsTabDeps): void {
  const {
    player,
    currentUser,
    activeTeamName = '',
    userAccessRegistry,
    publishActivityNotification,
    isReadOnlyForPlayer = false,
    stats,
    persistCurrentTeamState,
    renderRoster,
    openCustomPromptModal,
    showToast,
    reopenAttendanceTab
  } = deps;

  const fbCountEl = document.getElementById('playerProfileFeedbackCount');
  const fbCatSel = document.getElementById('newFeedbackCategorySelect') as HTMLSelectElement | null;
  const fbNoteInp = document.getElementById('newFeedbackNoteInput') as HTMLTextAreaElement | null;
  mountRichTextTextarea(fbNoteInp, { minHeight: 72, compact: true });
  const addFbBtn = document.getElementById('addPlayerFeedbackBtn');
  const fbListEl = document.getElementById('playerFeedbackLogList');

  const matchNotesHist = renderPlayerMatchNotesHistoryHtml(String(player?.name || ''), deps.savedGames);
  const matchNotesHistEl = document.getElementById('playerMatchNotesHistoryList');
  const isCoachView = isCoachOnlyRole(deps.currentUserRole);
  let seasonTrackerEl = document.getElementById('playerSeasonPlayingTimeCoachCard');
  if (isCoachView && matchNotesHistEl && !seasonTrackerEl) {
    seasonTrackerEl = document.createElement('div');
    seasonTrackerEl.id = 'playerSeasonPlayingTimeCoachCard';
    matchNotesHistEl.parentNode?.insertBefore(seasonTrackerEl, matchNotesHistEl);
  }
  if (seasonTrackerEl) {
    if (isCoachView) {
      seasonTrackerEl.innerHTML = renderPlayerSeasonMinutesTrackerHtml(String(player?.name || ''), deps.savedGames || []);
      seasonTrackerEl.style.display = 'block';
    } else {
      seasonTrackerEl.innerHTML = '';
      seasonTrackerEl.style.display = 'none';
    }
  }
  if (matchNotesHistEl) {
    matchNotesHistEl.innerHTML = isCoachView ? matchNotesHist.html : '';
    matchNotesHistEl.style.display = isCoachView && matchNotesHist.count > 0 ? 'block' : 'none';
  }

  const renderFeedbackLog = () => {
    if (!fbListEl) return;
    if (Array.isArray(player.feedbackLog) && player.feedbackLog.length > 1) {
      const cleaned = dedupePlayerFeedbackLog(player.feedbackLog);
      if (cleaned.length !== player.feedbackLog.length) {
        player.feedbackLog = cleaned;
        player.updatedAt = Date.now();
        persistCurrentTeamState({ immediate: true });
      }
    }
    const allLogs: Array<Record<string, any>> = Array.isArray(player.feedbackLog) ? player.feedbackLog : [];
    const visibleEntries = allLogs
      .map((fb, rawIdx) => ({ fb, rawIdx }))
      .filter(({ fb }) => isCoachView || fb?.visibility !== 'private');
    const histCountForRole = isCoachView ? matchNotesHist.count : 0;
    if (fbCountEl) fbCountEl.textContent = String(visibleEntries.length + histCountForRole);
    if (visibleEntries.length === 0) {
      fbListEl.innerHTML = histCountForRole > 0
        ? ''
        : '<div style="font-size:0.78rem;color:#64748b;padding:16px;text-align:center;border:1px dashed #cbd5e1;border-radius:10px;background:#f8fafc;">No coaching feedback entries logged yet.</div>';
      return;
    }
    fbListEl.innerHTML = visibleEntries
      .map(({ fb, rawIdx }) => {
        const isPrivate = fb?.visibility === 'private';
        const catBadge =
          fb.category === 'Game Evaluation'
            ? 'badge-emerald'
            : fb.category === '1-on-1 Check-In' || fb.category === 'Player Reflection'
              ? 'badge-amber'
              : 'badge-navy';
        const visBadge = isCoachView
          ? '<span class="fb-vis-badge ' + (isPrivate ? 'is-private' : 'is-public') + '">' +
              (isPrivate ? 'Coach Only' : 'Shared') +
            '</span>'
          : '';
        const toggleBtn =
          isCoachView && !isReadOnlyForPlayer
            ? '<button type="button" class="fb-vis-toggle-btn ' + (isPrivate ? 'is-approve' : 'is-hide') + '" data-vis-fidx="' + rawIdx + '">' +
                (isPrivate ? 'Approve for Player' : 'Make Private') +
              '</button>'
            : '';
        return (
          '<div class="fb-log-item' + (isCoachView && isPrivate ? ' is-private-item' : '') + '">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;flex-wrap:wrap;">' +
              '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
                '<span class="badge ' + catBadge + '">' + escapeHtml(fb.category || 'Training Note') + '</span>' +
                visBadge +
                '<span style="font-size:0.72rem;font-weight:700;color:#64748b;">' + escapeHtml(fb.date || '') + ' • ' + escapeHtml(fb.author || 'Coach') + '</span>' +
              '</div>' +
              (!isReadOnlyForPlayer
                ? '<div style="display:inline-flex;align-items:center;gap:6px;">' +
                    toggleBtn +
                    '<button type="button" class="remove-feedback-entry-btn" data-fidx="' + rawIdx + '" style="background:none;border:none;color:#dc2626;font-weight:900;font-size:0.95rem;cursor:pointer;padding:0 4px;" title="Delete note">&times;</button>' +
                  '</div>'
                : '') +
            '</div>' +
            '<div style="font-size:0.82rem;color:#1e293b;line-height:1.45;">' + renderRichTextDisplayHtml(fb.note || '') + '</div>' +
          '</div>'
        );
      })
      .join('');

    fbListEl.querySelectorAll('.fb-vis-toggle-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        if (!isCoachView || isReadOnlyForPlayer) return;
        const fIdx = parseInt(btn.getAttribute('data-vis-fidx') || '-1', 10);
        const entry = player.feedbackLog?.[fIdx];
        if (!entry) return;
        const becomingPublic = entry.visibility === 'private';
        entry.visibility = becomingPublic ? 'public' : 'private';
        player.updatedAt = Date.now();
        persistCurrentTeamState({ immediate: true });
        renderFeedbackLog();
        if (becomingPublic) {
          notifyTargetedPlayer(publishActivityNotification, {
            kind: 'player_review_added',
            entityType: 'player',
            entityId: String(entry.id || 'feedback'),
            title: 'Coach shared a Match Day note to your profile',
            teamName: activeTeamName,
            player,
            userAccessRegistry
          });
          showToast('Approved — now visible to ' + (player.name || 'player') + '.');
        } else {
          showToast('Set to Coach Only (hidden from player).');
        }
      };
    });

    fbListEl.querySelectorAll('.remove-feedback-entry-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        if (isReadOnlyForPlayer) return;
        const fIdx = parseInt(btn.getAttribute('data-fidx') || '0', 10);
        player.feedbackLog.splice(fIdx, 1);
        player.updatedAt = Date.now();
        persistCurrentTeamState({ immediate: true });
        renderFeedbackLog();
      };
    });
  };
  renderFeedbackLog();

  if (addFbBtn && fbNoteInp) {
    addFbBtn.onclick = () => {
      if (isReadOnlyForPlayer) return;
      const rawNote = fbNoteInp.value || '';
      if (!richTextToPlainText(rawNote)) {
        showToast('Enter a coaching feedback note first.');
        return;
      }
      const noteText = sanitizeRichTextHtml(rawNote);
      const authorName =
        (currentUser && (currentUser.displayName || (currentUser.email ? String(currentUser.email).split('@')[0] : ''))) ||
        ((document.getElementById('sessionCoachInput') as HTMLInputElement | null) || {}).value ||
        'Coach';
      if (!Array.isArray(player.feedbackLog)) player.feedbackLog = [];
      player.feedbackLog.unshift({
        id: 'fb_' + Date.now(),
        date: getLocalTodayIso(),
        author: authorName,
        category: fbCatSel ? fbCatSel.value : 'Training Note',
        note: noteText
      });
      fbNoteInp.value = '';
      player.updatedAt = Date.now();
      persistCurrentTeamState({ immediate: true });
      renderFeedbackLog();
      const catLabel = fbCatSel ? fbCatSel.value : 'Coaching Feedback';
      notifyTargetedPlayer(publishActivityNotification, {
        kind: 'player_review_added',
        entityType: 'player',
        entityId: 'feedback',
        title: 'New Coaching Review (' + catLabel + ') posted to your profile',
        teamName: activeTeamName,
        player,
        userAccessRegistry
      });
      showToast('Logged ' + catLabel + '!');
    };
  }

  const rateEl = document.getElementById('playerAttStatRate');
  const presEl = document.getElementById('playerAttStatPresent');
  const excEl = document.getElementById('playerAttStatExcused');
  const unexcEl = document.getElementById('playerAttStatUnexcused');
  const listEl = document.getElementById('playerAttHistoryList');

  if (rateEl) rateEl.textContent = stats.total > 0 ? stats.rate + '%' : '—';
  if (presEl) presEl.textContent = String(stats.present);
  if (excEl) excEl.textContent = String(stats.excused);
  if (unexcEl) unexcEl.textContent = String(stats.unexcused);

  if (listEl) {
    if (stats.history.length === 0) {
      listEl.innerHTML =
        '<div style="background:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;padding:18px;text-align:center;font-size:0.8rem;color:#64748b;">' +
          'No saved training sessions or games logged for <strong>' + escapeHtml(player.name) + '</strong> yet.' +
        '</div>';
    } else {
      listEl.innerHTML = stats.history
        .map((item, hIdx) => {
          const isPres = item.status === 'present';
          const isExc = item.status === 'excused';
          const badgeClass = isPres ? 'badge-emerald' : isExc ? 'badge-amber' : 'badge-red';
          const statusLabel = isPres ? 'Present' : isExc ? 'Excused Absent' : 'Not Present';
          return (
            '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">' +
              '<div style="flex:1;min-width:190px;">' +
                '<div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;">' +
                  '<span class="badge ' + badgeClass + '">' + statusLabel + '</span>' +
                  '<span style="font-size:0.72rem;font-weight:700;color:#64748b;">' +
                    escapeHtml(item.date || '') + ' • ' + (item.eventType === 'game' ? 'Match' : 'Training') +
                  '</span>' +
                '</div>' +
                '<div style="font-size:0.84rem;font-weight:800;color:#0A2647;">' + escapeHtml(item.title || 'Session') + '</div>' +
                (!isPres
                  ? '<div style="font-size:0.75rem;color:#991b1b;margin-top:3px;"><strong>Reason:</strong> ' + escapeHtml(item.reason || 'No reason noted') + '</div>'
                  : '') +
              '</div>' +
              (!isReadOnlyForPlayer
                ? '<button type="button" class="btn btn-outline btn-sm edit-att-history-note-btn" data-hidx="' + hIdx + '" style="font-size:0.7rem;">Edit Note</button>'
                : '') +
            '</div>'
          );
        })
        .join('');

      listEl.querySelectorAll('.edit-att-history-note-btn').forEach(node => {
        const btn = node as HTMLButtonElement;
        btn.onclick = () => {
          if (isReadOnlyForPlayer) return;
          const hIdx = parseInt(btn.getAttribute('data-hidx') || '0', 10);
          const entry = player.attendanceHistory[hIdx];
          if (!entry) return;
          openCustomPromptModal(
            'Update Absence Reason (' + (entry.date || '') + ')',
            'Enter reason why ' + player.name + ' missed ' + (entry.title || 'this event') + ':',
            entry.reason || '',
            newReason => {
              entry.reason = (newReason || '').trim();
              if (entry.status === 'present' && entry.reason) entry.status = 'unexcused';
              player.updatedAt = Date.now();
              persistCurrentTeamState({ immediate: true });
              reopenAttendanceTab();
              renderRoster();
              showToast('Updated attendance note for ' + player.name);
            }
          );
        };
      });
    }
  }
}
