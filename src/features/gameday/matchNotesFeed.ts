import type { MatchCoachingNote } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { getNoteAssociatedPlayers, renderNoteAudioAndTagsHtml } from './playerNameMatcher.ts';

let activeNotesFilter: 'all' | 'players' | 'team' = 'all';

export function renderMatchNotesFeedView(params: {
  containerEl: HTMLElement | null;
  notes: MatchCoachingNote[];
  isReadOnly: boolean;
  isNoteLinked?: (note: MatchCoachingNote) => boolean;
  onSendToFeedback?: (note: MatchCoachingNote) => void;
  onAddNote: () => void;
  onEditPlayerNote: (playerName: string, pos?: string, editingNoteId?: string) => void;
  onDeleteNote: (noteId: string) => void;
}): void {
  const { containerEl, notes, isReadOnly, isNoteLinked, onSendToFeedback, onAddNote, onEditPlayerNote, onDeleteNote } = params;
  if (!containerEl) return;
  const list = Array.isArray(notes) ? notes : [];
  const filtered = list.filter(n => {
    if (activeNotesFilter === 'all') return true;
    if (activeNotesFilter === 'players') return Boolean(n.playerName);
    if (activeNotesFilter === 'team') return !n.playerName;
    return true;
  });

  const filters: Array<{ key: typeof activeNotesFilter; label: string }> = [
    { key: 'all', label: 'All (' + list.length + ')' },
    { key: 'players', label: 'Players' },
    { key: 'team', label: 'Team' }
  ];

  containerEl.innerHTML =
    '<div class="gd-notes-toolbar">' +
      '<div class="gd-notes-filters">' +
        filters.map(f =>
          '<button type="button" class="gd-notes-filter-btn' + (activeNotesFilter === f.key ? ' is-active' : '') + '" data-notes-filter="' + f.key + '">' + escapeHtml(f.label) + '</button>'
        ).join('') +
      '</div>' +
      (isReadOnly ? '' : '<button type="button" class="btn btn-emerald btn-sm" id="gdAddMatchNoteFeedBtn">+ Team Note</button>') +
    '</div>' +
    (filtered.length === 0
      ? '<div class="gd-notes-empty">No live match notes logged yet. Click and hold any player during a match to add a note or open their profile, or use <strong>+ Team Note</strong> for the whole team.</div>'
      : '<div class="gd-notes-feed-list">' +
          filtered.map(n => {
            const who = n.playerName ? formatPlayerShortName(n.playerName) : 'Whole Team';
            const taggedPlayers = getNoteAssociatedPlayers(n);
            const canLink = !isReadOnly && Boolean(onSendToFeedback) && taggedPlayers.length > 0;
            const linked = canLink && Boolean(isNoteLinked?.(n));
            return (
              '<div class="gd-note-feed-item">' +
                '<div class="gd-note-feed-top">' +
                  '<div class="gd-note-feed-meta">' +
                    '<button type="button" class="gd-note-feed-who" data-open-player="' + escapeHtml(n.playerName || '') + '" data-open-pos="' + escapeHtml(n.position || '') + '">' +
                      escapeHtml(who) +
                      (n.position ? ' <span class="gd-note-feed-pos">' + escapeHtml(n.position) + '</span>' : '') +
                    '</button>' +
                    '<span class="gd-note-mini-time">H' + (n.half || 1) + ' • ' + escapeHtml(n.minute) + '</span>' +
                  '</div>' +
                  '<div class="gd-note-feed-actions">' +
                    (canLink
                      ? '<button type="button" class="gd-note-link-fb-btn' + (linked ? ' is-linked' : '') + '" data-link-fb-id="' + escapeHtml(n.id) + '"' + (linked ? ' disabled' : '') + ' title="' + (linked ? 'Already linked to player Coaching Feedback' : 'Copy note to player Coaching Feedback') + '">' +
                          (linked ? '&#10003; Linked' : '&rarr; Feedback') +
                        '</button>'
                      : '') +
                    (isReadOnly ? '' : '<button type="button" class="gd-note-edit-btn" data-edit-id="' + escapeHtml(n.id) + '" data-open-player="' + escapeHtml(n.playerName || '') + '" data-open-pos="' + escapeHtml(n.position || '') + '" aria-label="Edit note">Edit</button>') +
                    (isReadOnly ? '' : '<button type="button" class="gd-note-del-btn" data-del-id="' + escapeHtml(n.id) + '" aria-label="Delete note">&times;</button>') +
                  '</div>' +
                '</div>' +
                '<div class="gd-note-feed-text">' + escapeHtml(n.text) + '</div>' +
                renderNoteAudioAndTagsHtml(n) +
              '</div>'
            );
          }).join('') +
        '</div>');

  containerEl.querySelectorAll<HTMLButtonElement>('[data-notes-filter]').forEach(btn => {
    btn.onclick = () => {
      activeNotesFilter = (btn.dataset.notesFilter as typeof activeNotesFilter) || 'all';
      renderMatchNotesFeedView(params);
    };
  });
  document.getElementById('gdAddMatchNoteFeedBtn')?.addEventListener('click', onAddNote);
  containerEl.querySelectorAll<HTMLButtonElement>('.gd-note-feed-who').forEach(btn => {
    btn.onclick = () => onEditPlayerNote(btn.dataset.openPlayer || '', btn.dataset.openPos || '');
  });
  containerEl.querySelectorAll<HTMLButtonElement>('[data-link-fb-id]').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.linkFbId || '';
      const target = list.find(item => item && item.id === id);
      if (target && onSendToFeedback) onSendToFeedback(target);
    };
  });
  containerEl.querySelectorAll<HTMLButtonElement>('.gd-note-edit-btn').forEach(btn => {
    btn.onclick = () => onEditPlayerNote(btn.dataset.openPlayer || '', btn.dataset.openPos || '', btn.dataset.editId || undefined);
  });
  containerEl.querySelectorAll<HTMLButtonElement>('.gd-note-del-btn').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.delId || '';
      if (id) onDeleteNote(id);
    };
  });
}

export function renderPlayerMatchNotesHistoryHtml(
  playerName: string,
  savedGames: Array<Record<string, any>> | undefined
): { count: number; html: string } {
  const key = String(playerName || '').trim().toLowerCase();
  if (!key || !Array.isArray(savedGames) || savedGames.length === 0) return { count: 0, html: '' };
  const rows: Array<{ date: string; opponent: string; half: number; minute: string; position: string; text: string; createdAt: number }> = [];
  savedGames.forEach(g => {
    if (!g || !Array.isArray(g.matchNotes)) return;
    g.matchNotes.forEach((n: MatchCoachingNote) => {
      if (!n || !n.text || !getNoteAssociatedPlayers(n).some(p => p.toLowerCase() === key)) return;
      rows.push({
        date: String(g.date || ''),
        opponent: String(g.opponent || 'Opponent'),
        half: Number(n.half || 1),
        minute: String(n.minute || '00:00'),
        position: String(n.position || ''),
        text: String(n.text || ''),
        createdAt: Number(n.createdAt || g.updatedAt || 0)
      });
    });
  });
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  if (rows.length === 0) return { count: 0, html: '' };
  const html =
    '<div class="gd-profile-match-notes-wrap">' +
      '<div class="gd-profile-match-notes-head">Past Match Notes (' + rows.length + ')</div>' +
      rows.map(r =>
        '<div class="gd-profile-match-note-item">' +
          '<div class="gd-profile-match-note-meta">' +
            '<strong>vs ' + escapeHtml(r.opponent) + '</strong>' +
            (r.date ? '<span>' + escapeHtml(r.date) + '</span>' : '') +
            '<span>H' + r.half + ' ' + escapeHtml(r.minute) + (r.position ? ' • ' + escapeHtml(r.position) : '') + '</span>' +
          '</div>' +
          '<div class="gd-profile-match-note-text">' + escapeHtml(r.text) + '</div>' +
        '</div>'
      ).join('') +
    '</div>';
  return { count: rows.length, html };
}

export function formatMatchNotesForTrainingSignals(notes: MatchCoachingNote[] | undefined): {
  workOnText: string;
  generalText: string;
  snippet: string;
} {
  const list = Array.isArray(notes) ? notes : [];
  if (list.length === 0) return { workOnText: '', generalText: '', snippet: '' };
  const workOnItems = list.filter(n => n.category === 'work_on');
  const otherItems = list.filter(n => n.category !== 'work_on');
  const fmt = (n: MatchCoachingNote) =>
    (n.playerName ? formatPlayerShortName(n.playerName) + ': ' : 'Team: ') + n.text;
  const workOnText = workOnItems.map(fmt).join(' • ');
  const generalText = otherItems.map(fmt).join(' • ');
  const snippet = (workOnItems.length ? workOnItems : list).slice(0, 2).map(fmt).join(' • ');
  return { workOnText, generalText, snippet };
}
