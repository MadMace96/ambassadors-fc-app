import type { PlayerRecord, PublishNotificationInput, TeamFilmLinkRecord } from '../../shared/contracts.ts';
import { isTrainOnlyPositionToken } from '../../shared/utils/evaluation.ts';
import { sanitizeExternalHttpUrl } from '../../shared/utils/media.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { notifyTargetedPlayer } from '../governance/notificationFilter.ts';
import {
  doesPlayerMatchVideoCategory,
  getVideoIdentityKey,
  resolveVideoCanonicalUrl
} from './positionVideoFilter.ts';

export interface SendVideoModalContext {
  activeTeamName: string;
  currentUser: Record<string, any> | null;
  rosterPlayers: PlayerRecord[];
  teamFilmLinks: TeamFilmLinkRecord[];
  userAccessRegistry?: Record<string, any>;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
  onPersistTeamState: () => Promise<void> | void;
  onRefreshFilmTab: () => void;
  showToast: (msg: string, opts?: { kind?: 'error' | 'warning' | 'info' }) => void;
}

const MODAL_ID = 'sendLibraryVideoModalBackdrop';

function ensureModalRoot(): HTMLElement {
  let backdrop = document.getElementById(MODAL_ID);
  if (backdrop) return backdrop;
  backdrop = document.createElement('div');
  backdrop.id = MODAL_ID;
  backdrop.className = 'modal-backdrop send-video-backdrop';
  backdrop.innerHTML = '<div class="modal-card send-video-card" role="dialog" aria-modal="true" aria-labelledby="sendVideoModalHeading"></div>';
  document.body.appendChild(backdrop);
  return backdrop;
}

export function openSendLibraryVideoToPlayerModal(
  vidItem: Record<string, any>,
  ctx: SendVideoModalContext
): void {
  const safeUrl = sanitizeExternalHttpUrl(resolveVideoCanonicalUrl(vidItem));
  if (!safeUrl) {
    ctx.showToast('This clip needs a valid http/https video URL before sending.', { kind: 'warning' });
    return;
  }

  const players = (Array.isArray(ctx.rosterPlayers) ? ctx.rosterPlayers : [])
    .filter(p => p && String(p.name || '').trim())
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  if (players.length === 0) {
    ctx.showToast('No players on ' + (ctx.activeTeamName || 'this team') + ' roster yet.', { kind: 'warning' });
    return;
  }

  const vidKey = getVideoIdentityKey(safeUrl);
  const alreadySentSet = new Set<string>();
  (Array.isArray(ctx.teamFilmLinks) ? ctx.teamFilmLinks : []).forEach(link => {
    if (!link || !link.playerName) return;
    if (getVideoIdentityKey(link.url) === vidKey || (vidItem.id && link.libraryVideoId === String(vidItem.id))) {
      alreadySentSet.add(String(link.playerName || '').trim().toLowerCase());
    }
  });

  const videoCategory = String(vidItem.category || '').trim();
  const matchedPlayerIndices = players
    .map((p, idx) => {
      const cleanPos = Array.isArray(p.positions)
        ? p.positions.filter(pos => !isTrainOnlyPositionToken(pos))
        : [];
      return doesPlayerMatchVideoCategory(cleanPos, videoCategory) ? idx : -1;
    })
    .filter(idx => idx >= 0);

  const selectedIndices = new Set<number>();
  const backdrop = ensureModalRoot();
  const card = backdrop.querySelector('.send-video-card') as HTMLElement | null;
  if (!card) return;

  const closeModal = () => {
    backdrop.classList.remove('open');
    card.innerHTML = '';
    document.removeEventListener('keydown', onKeyDown, true);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    closeModal();
  };

  const renderModal = () => {
    const canMatchPosition = videoCategory && videoCategory.toLowerCase() !== 'culture' && matchedPlayerIndices.length > 0;
    card.innerHTML =
      '<div class="send-video-header">' +
        '<div>' +
          '<h3 id="sendVideoModalHeading" class="send-video-title">Send Video to Players</h3>' +
          '<p class="send-video-sub">' + escapeHtml(ctx.activeTeamName || 'Active Team') + ' &bull; ' + escapeHtml(vidItem.title || 'Training Video') + '</p>' +
        '</div>' +
        '<button type="button" id="sendVideoCloseBtn" class="btn btn-outline btn-sm" aria-label="Close">&times;</button>' +
      '</div>' +
      '<div class="send-video-clip-meta">' +
        '<span class="badge badge-navy">' + escapeHtml(videoCategory || 'Club Library') + '</span>' +
        (vidItem.subCategory ? '<span class="badge badge-amber">' + escapeHtml(vidItem.subCategory) + '</span>' : '') +
      '</div>' +
      '<div class="send-video-quick-row">' +
        (canMatchPosition
          ? '<button type="button" id="sendVideoSelectMatchBtn" class="btn btn-outline btn-sm">Select ' +
              escapeHtml(videoCategory) + ' (' + matchedPlayerIndices.length + ')' +
            '</button>'
          : '') +
        '<button type="button" id="sendVideoSelectAllBtn" class="btn btn-outline btn-sm">Select All</button>' +
        '<button type="button" id="sendVideoClearBtn" class="btn btn-outline btn-sm">Clear</button>' +
      '</div>' +
      '<div class="send-video-players-list">' +
        players
          .map((p, idx) => {
            const cleanPos = (Array.isArray(p.positions) ? p.positions : [])
              .filter(pos => !isTrainOnlyPositionToken(pos));
            const isChecked = selectedIndices.has(idx);
            const isMatched = matchedPlayerIndices.includes(idx) && videoCategory.toLowerCase() !== 'culture';
            const wasSent = alreadySentSet.has(String(p.name || '').trim().toLowerCase());
            return (
              '<label class="send-video-player-row' + (isChecked ? ' is-selected' : '') + '">' +
                '<input type="checkbox" class="send-video-player-cb" data-pidx="' + idx + '"' + (isChecked ? ' checked' : '') + ' />' +
                '<div class="send-video-player-info">' +
                  '<div class="send-video-player-name">' +
                    (p.jerseyNumber ? '<span class="send-video-jersey">#' + escapeHtml(p.jerseyNumber) + '</span>' : '') +
                    '<span>' + escapeHtml(p.name) + '</span>' +
                  '</div>' +
                  '<div class="send-video-player-pos">' +
                    escapeHtml(cleanPos.length ? cleanPos.join(', ') : 'No positions set') +
                    (isMatched ? ' &bull; Position match' : '') +
                    (wasSent ? ' &bull; Already sent' : '') +
                  '</div>' +
                '</div>' +
              '</label>'
            );
          })
          .join('') +
      '</div>' +
      '<div class="send-video-note-wrap">' +
        '<label class="label" for="sendVideoCoachingNoteInput">Coaching Note (Optional)</label>' +
        '<textarea id="sendVideoCoachingNoteInput" class="textarea" rows="2" placeholder="Focus on scanning before receiving or specific timestamps..."></textarea>' +
      '</div>' +
      '<div class="send-video-footer">' +
        '<button type="button" id="sendVideoCancelBtn" class="btn btn-outline btn-sm">Cancel</button>' +
        '<button type="button" id="sendVideoConfirmBtn" class="btn btn-emerald btn-sm"' +
          (selectedIndices.size === 0 ? ' disabled' : '') + '>' +
          (selectedIndices.size > 0
            ? 'Send Video (' + selectedIndices.size + ')'
            : 'Send Video') +
        '</button>' +
      '</div>';

    const syncConfirmBtn = () => {
      const btn = document.getElementById('sendVideoConfirmBtn') as HTMLButtonElement | null;
      if (!btn) return;
      btn.disabled = selectedIndices.size === 0;
      btn.textContent = selectedIndices.size > 0 ? 'Send Video (' + selectedIndices.size + ')' : 'Send Video';
    };

    card.querySelectorAll('.send-video-player-cb').forEach(node => {
      const cb = node as HTMLInputElement;
      cb.onchange = () => {
        const pIdx = parseInt(cb.getAttribute('data-pidx') || '-1', 10);
        if (pIdx < 0) return;
        if (cb.checked) selectedIndices.add(pIdx);
        else selectedIndices.delete(pIdx);
        cb.closest('.send-video-player-row')?.classList.toggle('is-selected', cb.checked);
        syncConfirmBtn();
      };
    });

    const noteEl = () => (document.getElementById('sendVideoCoachingNoteInput') as HTMLTextAreaElement | null)?.value || '';
    const restoreNote = (prev: string) => {
      const el = document.getElementById('sendVideoCoachingNoteInput') as HTMLTextAreaElement | null;
      if (el && prev) el.value = prev;
    };

    document.getElementById('sendVideoSelectMatchBtn')?.addEventListener('click', () => {
      const savedNote = noteEl();
      matchedPlayerIndices.forEach(i => selectedIndices.add(i));
      renderModal();
      restoreNote(savedNote);
    });
    document.getElementById('sendVideoSelectAllBtn')?.addEventListener('click', () => {
      const savedNote = noteEl();
      players.forEach((_, i) => selectedIndices.add(i));
      renderModal();
      restoreNote(savedNote);
    });
    document.getElementById('sendVideoClearBtn')?.addEventListener('click', () => {
      const savedNote = noteEl();
      selectedIndices.clear();
      renderModal();
      restoreNote(savedNote);
    });
    document.getElementById('sendVideoCloseBtn')?.addEventListener('click', closeModal);
    document.getElementById('sendVideoCancelBtn')?.addEventListener('click', closeModal);

    document.getElementById('sendVideoConfirmBtn')?.addEventListener('click', () => {
      if (selectedIndices.size === 0) return;
      const coachingNote = noteEl().trim();
      const now = Date.now();
      const todayIso = getLocalTodayIso();
      const vidTitle = String(vidItem.title || 'Assigned Library Video').trim();
      const libId = vidItem.id ? String(vidItem.id) : '';
      const createdByName = String(ctx.currentUser?.displayName || '').trim() || 'Coach';
      const createdByEmail = String(ctx.currentUser?.email || '').trim().toLowerCase();

      const recipients: PlayerRecord[] = [];
      selectedIndices.forEach(idx => {
        const p = players[idx];
        if (p) recipients.push(p);
      });

      recipients.forEach((player, offset) => {
        const pName = String(player.name || '').trim();
        const existing = ctx.teamFilmLinks.find(
          l =>
            l &&
            String(l.playerName || '').trim().toLowerCase() === pName.toLowerCase() &&
            (getVideoIdentityKey(l.url) === vidKey || (libId && l.libraryVideoId === libId))
        );
        const savedId = existing ? existing.id : 'tf_' + (now + offset) + '_' + Math.random().toString(36).slice(2, 7);
        const defaultNote = videoCategory ? 'Assigned from Club Library (' + videoCategory + ')' : 'Assigned by Coach';
        if (existing) {
          existing.teamName = ctx.activeTeamName || existing.teamName;
          existing.title = vidTitle;
          existing.url = safeUrl;
          existing.notes = coachingNote || existing.notes || defaultNote;
          existing.eventDate = todayIso;
          existing.sourceCategory = videoCategory || existing.sourceCategory;
          existing.libraryVideoId = libId || existing.libraryVideoId;
          existing.updatedAt = now + offset;
        } else {
          ctx.teamFilmLinks.unshift({
            id: savedId,
            teamName: ctx.activeTeamName || undefined,
            title: vidTitle,
            url: safeUrl,
            playerName: pName,
            category: 'Personal Review',
            libraryVideoId: libId || undefined,
            sourceCategory: videoCategory || undefined,
            eventDate: todayIso,
            notes: coachingNote || defaultNote,
            createdByName,
            createdByEmail,
            createdAt: now + offset,
            updatedAt: now + offset
          });
        }
        notifyTargetedPlayer(ctx.publishActivityNotification, {
          kind: 'player_film_posted',
          entityType: 'player_film',
          entityId: savedId,
          title: 'Coach sent you a video: ' + vidTitle,
          teamName: ctx.activeTeamName,
          player,
          userAccessRegistry: ctx.userAccessRegistry,
          requiredLibraryAccess: 'videos',
          eventDate: todayIso
        });
      });

      closeModal();
      void ctx.onPersistTeamState();
      ctx.onRefreshFilmTab();
      ctx.showToast(
        'Sent "' + vidTitle + '" to ' + recipients.length + ' player' + (recipients.length === 1 ? '' : 's') + '!'
      );
    });
  };

  renderModal();
  backdrop.classList.add('open');
  backdrop.onclick = e => {
    if (e.target === backdrop) closeModal();
  };
  document.addEventListener('keydown', onKeyDown, true);
}
