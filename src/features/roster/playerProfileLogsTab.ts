import type { PublishNotificationInput } from '../../shared/contracts.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { notifyTargetedPlayer } from '../governance/notificationFilter.ts';
import { getNoteAssociatedPlayers } from '../gameday/playerNameMatcher.ts';
import { isMatchNoteLinkedToPlayer, linkMatchNoteToPlayerFeedback } from '../gameday/matchNoteFeedbackLink.ts';
import { mountTextareaVoiceDictation } from '../../shared/utils/voiceDictation.ts';
import { syncProfileDropdownLabels } from './profilePagesController.ts';
import { feedbackItemDomId } from './profileProgressDropdowns.ts';
import { openFeedbackDetailModal } from './feedbackDetailModal.ts';
import { renderPlayerSeasonStatsCardIntoDom } from './playerMatchStats.ts';
import {
  mountRichTextTextarea,
  renderRichTextDisplayHtml,
  richTextToPlainText,
  sanitizeRichTextHtml
} from '../session-builder/bulletEditor.ts';

export interface PlayerLogsTabDeps {
  player: Record<string, any>;
  currentUser: Record<string, any> | null;
  activeTeamName?: string;
  userAccessRegistry?: Record<string, any>;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
  isReadOnlyForPlayer?: boolean;
  savedGames?: Array<Record<string, any>>;
  rosterPlayers?: Array<Record<string, any>>;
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
    savedGames = [],
    rosterPlayers = [],
    stats,
    persistCurrentTeamState,
    renderRoster,
    openCustomPromptModal,
    showToast,
    reopenAttendanceTab
  } = deps;

  const fbCountBadgeEl = document.getElementById('playerProfileFeedbackCountBadge');
  const fbCatSel = document.getElementById('newFeedbackCategorySelect') as HTMLSelectElement | null;
  const fbNoteInp = document.getElementById('newFeedbackNoteInput') as HTMLTextAreaElement | null;
  const fbDictateBtn = document.getElementById('dictatePlayerFeedbackBtn') as HTMLButtonElement | null;
  mountRichTextTextarea(fbNoteInp, { minHeight: 72, compact: true });
  mountTextareaVoiceDictation({
    textareaEl: fbNoteInp,
    buttonEl: fbDictateBtn,
    disabled: isReadOnlyForPlayer,
    getRosterHints: () => rosterPlayers,
    showToast
  });
  const addFbBtn = document.getElementById('addPlayerFeedbackBtn');
  const fbListEl = document.getElementById('playerFeedbackLogList');
  const matchNotesEl = document.getElementById('playerMatchNotesHistoryList');

  const renderFeedbackLog = () => {
    if (!fbListEl) return;
    const logs: Array<Record<string, any>> = Array.isArray(player.feedbackLog) ? player.feedbackLog : [];
    const countText = String(logs.length);
    if (fbCountBadgeEl) fbCountBadgeEl.textContent = countText;
    syncProfileDropdownLabels();
    if (logs.length === 0) {
      fbListEl.innerHTML =
        '<div style="font-size:0.78rem;color:#64748b;padding:16px;text-align:center;border:1px dashed #cbd5e1;border-radius:10px;background:#f8fafc;">No coaching feedback entries logged yet.</div>';
      return;
    }
    fbListEl.innerHTML = logs
      .map((fb, fIdx) => {
        const catBadge =
          fb.category === 'Game Evaluation'
            ? 'badge-emerald'
            : fb.category === '1-on-1 Check-In' || fb.category === 'Player Reflection'
              ? 'badge-amber'
              : 'badge-navy';
        const rowId = feedbackItemDomId(fb, fIdx);
        return (
          '<div id="' + escapeHtml(rowId) + '" class="profile-pane-item profile-pane-item-btn pf-log-item" data-fidx="' + fIdx + '" role="button" tabindex="0">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;width:100%;">' +
              '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0;">' +
                '<span class="badge ' + catBadge + '">' + escapeHtml(fb.category || 'Training Note') + '</span>' +
                '<span class="profile-pane-item-date">' + escapeHtml(fb.date || '') + ' • ' + escapeHtml(fb.author || 'Coach') + '</span>' +
              '</div>' +
              '<div style="display:inline-flex;align-items:center;gap:8px;flex-shrink:0;">' +
                '<span class="profile-pane-item-open" aria-hidden="true">Open</span>' +
                (!isReadOnlyForPlayer
                  ? '<button type="button" class="remove-feedback-entry-btn" data-fidx="' + fIdx + '" style="background:none;border:none;color:#dc2626;font-weight:900;font-size:0.95rem;cursor:pointer;padding:0 4px;" title="Delete note">&times;</button>'
                  : '') +
              '</div>' +
            '</div>' +
            '<div class="profile-pane-item-note">' + renderRichTextDisplayHtml(fb.note || '') + '</div>' +
          '</div>'
        );
      })
      .join('');

    fbListEl.querySelectorAll<HTMLElement>('.pf-log-item').forEach(row => {
      const openRow = () => {
        const idx = parseInt(row.getAttribute('data-fidx') || '-1', 10);
        if (idx >= 0 && logs[idx]) openFeedbackDetailModal(logs[idx], String(player.name || 'Player'));
      };
      row.onclick = openRow;
      row.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openRow();
        }
      };
    });

    fbListEl.querySelectorAll('.remove-feedback-entry-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = e => {
        e.stopPropagation();
        if (isReadOnlyForPlayer) return;
        const fIdx = parseInt(btn.getAttribute('data-fidx') || '0', 10);
        player.feedbackLog.splice(fIdx, 1);
        player.updatedAt = Date.now();
        persistCurrentTeamState({ immediate: true });
        renderFeedbackLog();
        renderMatchNotesHistory();
      };
    });
  };

  const renderMatchNotesHistory = () => {
    if (!matchNotesEl) return;
    const key = String(player?.name || '').trim().toLowerCase();
    const matched: Array<{ game: Record<string, any>; note: Record<string, any> }> = [];
    if (key && Array.isArray(savedGames)) {
      savedGames.forEach(g => {
        if (!g || !Array.isArray(g.matchNotes)) return;
        g.matchNotes.forEach((n: any) => {
          if (!n || !n.text) return;
          if (getNoteAssociatedPlayers(n).some(p => p.toLowerCase() === key)) {
            matched.push({ game: g, note: n });
          }
        });
      });
    }
    matched.sort((a, b) =>
      String(b.game.date || '').localeCompare(String(a.game.date || '')) ||
      Number(b.note.createdAt || b.game.updatedAt || 0) - Number(a.note.createdAt || a.game.updatedAt || 0)
    );
    if (matched.length === 0) {
      matchNotesEl.style.display = 'none';
      matchNotesEl.innerHTML = '';
      return;
    }
    matchNotesEl.style.display = 'block';
    matchNotesEl.innerHTML =
      '<div class="gd-profile-match-notes-wrap">' +
        '<div class="gd-profile-match-notes-head">Tagged Game Day Notes (' + matched.length + ')</div>' +
        matched.map((item, idx) => {
          const linked = isMatchNoteLinkedToPlayer(player, item.note.id);
          const opp = String(item.game.opponent || 'Opponent');
          const dt = String(item.game.date || '');
          const pos = item.note.position ? ' • ' + String(item.note.position) : '';
          return (
            '<div class="gd-profile-match-note-item">' +
              '<div class="gd-profile-match-note-head-row">' +
                '<div class="gd-profile-match-note-meta">' +
                  '<strong>vs ' + escapeHtml(opp) + '</strong>' +
                  (dt ? '<span>' + escapeHtml(dt) + '</span>' : '') +
                  '<span>H' + (Number(item.note.half) === 2 ? 2 : 1) + ' ' + escapeHtml(String(item.note.minute || '00:00')) + escapeHtml(pos) + '</span>' +
                '</div>' +
                (!isReadOnlyForPlayer
                  ? '<button type="button" class="gd-note-link-fb-btn copy-match-note-fb-btn' + (linked ? ' is-linked' : '') + '" data-mn-idx="' + idx + '"' + (linked ? ' disabled' : '') + '>' +
                      (linked ? '&#10003; Linked' : '+ Copy to Feedback') +
                    '</button>'
                  : '') +
              '</div>' +
              '<div class="gd-profile-match-note-text">' + escapeHtml(String(item.note.text || '')) + '</div>' +
            '</div>'
          );
        }).join('') +
      '</div>';

    matchNotesEl.querySelectorAll<HTMLButtonElement>('.copy-match-note-fb-btn').forEach(btn => {
      btn.onclick = () => {
        if (isReadOnlyForPlayer) return;
        const idx = parseInt(btn.getAttribute('data-mn-idx') || '-1', 10);
        const item = matched[idx];
        if (!item) return;
        const author =
          (currentUser && (currentUser.displayName || (currentUser.email ? String(currentUser.email).split('@')[0] : ''))) ||
          item.note.authorName ||
          'Coach';
        const res = linkMatchNoteToPlayerFeedback({
          player,
          note: item.note as any,
          ctx: { opponent: String(item.game.opponent || ''), date: String(item.game.date || ''), author }
        });
        if (res.added) {
          persistCurrentTeamState({ immediate: true });
          renderFeedbackLog();
          renderMatchNotesHistory();
          showToast('Added Game Day note to ' + player.name + '’s Coaching Feedback!');
        }
      };
    });
  };

  renderPlayerSeasonStatsCardIntoDom(player, savedGames);
  renderFeedbackLog();
  renderMatchNotesHistory();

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
