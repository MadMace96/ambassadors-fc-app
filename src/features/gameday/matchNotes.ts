import type { MatchCoachingNote, MatchNoteCategory } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { formatClockSeconds } from './clock.ts';
import { isGameDayReadOnly } from './gamedayBannerUi.ts';

export interface MatchNoteModalContext {
  getRosterPlayers: () => Array<{ name?: string; jerseyNumber?: string | number; positions?: string[] }>;
  getGameLineups: () => Record<number, Array<{ playerName?: string; pos?: string }>>;
  getGameMatchNotes: () => MatchCoachingNote[];
  getActiveHalf: () => number;
  getMatchClockSeconds: () => number;
  getAuthorName?: () => string;
  onSaveNote: (note: MatchCoachingNote) => void;
  onDeleteNote?: (noteId: string) => void;
  showToast?: (msg: string) => void;
}

let activeNotesFilter: 'all' | 'players' | 'team' = 'all';

function getCurrentPositionForPlayer(playerName: string, lineups: Record<number, any[]>, activeHalf: number): string {
  const key = String(playerName || '').trim().toLowerCase();
  if (!key) return '';
  const slots = Array.isArray(lineups?.[activeHalf]) ? lineups[activeHalf] : [];
  const found = slots.find(s => String(s?.playerName || '').trim().toLowerCase() === key);
  return found && found.pos ? String(found.pos).toUpperCase() : '';
}

export function countNotesForPlayer(playerName: string, notes: MatchCoachingNote[] | undefined): number {
  const key = String(playerName || '').trim().toLowerCase();
  if (!key || !Array.isArray(notes) || notes.length === 0) return 0;
  return notes.filter(n => String(n?.playerName || '').trim().toLowerCase() === key).length;
}

export function renderPlayerNoteBadgeHtml(playerName: string, notes: MatchCoachingNote[] | undefined, pos = ''): string {
  const count = countNotesForPlayer(playerName, notes);
  if (count <= 0) return '';
  return (
    '<button type="button" class="gd-note-count-badge" data-note-player="' +
    escapeHtml(playerName) +
    '" data-note-pos="' +
    escapeHtml(pos) +
    '" title="View or add coaching notes (' +
    count +
    ')" aria-label="' +
    count +
    ' coaching notes for ' +
    escapeHtml(playerName) +
    '">' +
    '&#9998; ' +
    count +
    '</button>'
  );
}

export function bindMatchNoteTriggers(
  containerEl: HTMLElement | null,
  onOpen: (playerName: string, pos?: string) => void
): void {
  if (!containerEl) return;
  containerEl.querySelectorAll<HTMLElement>('[data-note-player]').forEach(el => {
    el.addEventListener('click', e => {
      e.stopPropagation();
      e.preventDefault();
      const playerName = el.getAttribute('data-note-player') || '';
      const pos = el.getAttribute('data-note-pos') || '';
      onOpen(playerName, pos);
    });
  });
}

function ensureModalEl(): HTMLElement {
  let backdrop = document.getElementById('matchNoteModalBackdrop');
  if (backdrop) return backdrop;
  backdrop = document.createElement('div');
  backdrop.id = 'matchNoteModalBackdrop';
  backdrop.className = 'gd-note-modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'matchNoteModalTitle');
  backdrop.innerHTML =
    '<div class="gd-note-modal-card">' +
      '<div class="gd-note-modal-head">' +
        '<div>' +
          '<h3 id="matchNoteModalTitle" class="gd-note-modal-title">Live Match Note</h3>' +
          '<div id="matchNoteMetaLine" class="gd-note-modal-meta"></div>' +
        '</div>' +
        '<button type="button" class="btn btn-outline btn-sm" id="matchNoteCloseBtn" aria-label="Close note dialog">&times;</button>' +
      '</div>' +
      '<div class="gd-note-modal-body">' +
        '<label class="gd-note-field-label" for="matchNotePlayerSelect">Player or Whole Team</label>' +
        '<select id="matchNotePlayerSelect" class="select gd-note-player-select"></select>' +
        '<label class="gd-note-field-label" for="matchNoteTextInput">Note</label>' +
        '<textarea id="matchNoteTextInput" class="textarea gd-note-textarea" rows="4" placeholder="Write a note about this player or the whole team..."></textarea>' +
        '<div id="matchNoteExistingWrap" class="gd-note-existing-wrap" style="display:none;"></div>' +
      '</div>' +
      '<div class="gd-note-modal-foot">' +
        '<button type="button" class="btn btn-outline btn-sm" id="matchNoteCancelBtn">Cancel</button>' +
        '<button type="button" class="btn btn-emerald btn-sm" id="matchNoteSaveBtn">Save Note</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(backdrop);
  return backdrop;
}

export function openMatchNoteModal(
  ctx: MatchNoteModalContext,
  initialPlayerName = '',
  initialPos = '',
  initialCategory?: MatchNoteCategory
): void {
  if (typeof document === 'undefined') return;
  const backdrop = ensureModalEl();
  const sel = document.getElementById('matchNotePlayerSelect') as HTMLSelectElement;
  const metaLine = document.getElementById('matchNoteMetaLine') as HTMLElement;
  const textEl = document.getElementById('matchNoteTextInput') as HTMLTextAreaElement;
  const existingWrap = document.getElementById('matchNoteExistingWrap') as HTMLElement;
  const saveBtn = document.getElementById('matchNoteSaveBtn') as HTMLButtonElement;
  const cancelBtn = document.getElementById('matchNoteCancelBtn') as HTMLButtonElement;
  const closeBtn = document.getElementById('matchNoteCloseBtn') as HTMLButtonElement;

  const half = ctx.getActiveHalf() === 2 ? 2 : 1;
  const secs = Math.max(0, Math.floor(ctx.getMatchClockSeconds() || 0));
  const minute = formatClockSeconds(secs);
  const cleanInitialName = String(initialPlayerName || '').trim();
  const readOnly = isGameDayReadOnly();

  const roster = ctx.getRosterPlayers() || [];
  const uniqueNames = new Set<string>();
  const optionsHtml = ['<option value="">Whole Team</option>'];
  roster.forEach(p => {
    const nm = String(p?.name || '').trim();
    if (!nm || uniqueNames.has(nm.toLowerCase())) return;
    uniqueNames.add(nm.toLowerCase());
    const label = (p.jerseyNumber ? '#' + p.jerseyNumber + ' ' : '') + formatPlayerShortName(nm) + ' (' + nm + ')';
    optionsHtml.push('<option value="' + escapeHtml(nm) + '">' + escapeHtml(label) + '</option>');
  });
  if (cleanInitialName && !uniqueNames.has(cleanInitialName.toLowerCase())) {
    optionsHtml.push('<option value="' + escapeHtml(cleanInitialName) + '">' + escapeHtml(cleanInitialName) + '</option>');
  }
  sel.innerHTML = optionsHtml.join('');
  sel.value = cleanInitialName;
  sel.disabled = readOnly;

  const syncMeta = () => {
    const pName = sel.value;
    const pos = pName ? (pName === cleanInitialName && initialPos ? initialPos : getCurrentPositionForPlayer(pName, ctx.getGameLineups(), half)) : '';
    metaLine.textContent = 'H' + half + ' • ' + minute + (pos ? ' • ' + pos : '');
    const existing = (ctx.getGameMatchNotes() || []).filter(n =>
      pName ? String(n.playerName || '').toLowerCase() === pName.toLowerCase() : !n.playerName
    );
    if (existing.length > 0) {
      existingWrap.style.display = 'block';
      existingWrap.innerHTML =
        '<div class="gd-note-field-label">Logged This Game (' + existing.length + ')</div>' +
        existing.slice(0, 4).map(n =>
          '<div class="gd-note-mini-item">' +
            '<span class="gd-note-mini-time">H' + (n.half || 1) + ' ' + escapeHtml(n.minute) + '</span>' +
            '<span class="gd-note-mini-text">' + escapeHtml(n.text) + '</span>' +
            (readOnly || !ctx.onDeleteNote
              ? ''
              : '<button type="button" class="gd-note-del-btn" data-del-id="' + escapeHtml(n.id) + '" aria-label="Delete note">&times;</button>') +
          '</div>'
        ).join('');
      existingWrap.querySelectorAll<HTMLButtonElement>('.gd-note-del-btn').forEach(btn => {
        btn.onclick = () => {
          const id = btn.dataset.delId || '';
          if (id && ctx.onDeleteNote) {
            ctx.onDeleteNote(id);
            syncMeta();
          }
        };
      });
    } else {
      existingWrap.style.display = 'none';
      existingWrap.innerHTML = '';
    }
  };

  textEl.value = '';
  textEl.disabled = readOnly;
  saveBtn.style.display = readOnly ? 'none' : '';
  sel.onchange = () => {
    syncMeta();
  };

  const close = () => backdrop.classList.remove('open');
  cancelBtn.onclick = close;
  closeBtn.onclick = close;
  backdrop.onclick = e => {
    if (e.target === backdrop) close();
  };
  saveBtn.onclick = () => {
    const rawText = textEl.value.trim();
    if (!rawText) {
      ctx.showToast?.('Write a short note first.');
      textEl.focus();
      return;
    }
    const targetPlayer = sel.value;
    const pos = targetPlayer
      ? (targetPlayer === cleanInitialName && initialPos ? initialPos : getCurrentPositionForPlayer(targetPlayer, ctx.getGameLineups(), half))
      : '';
    const note: MatchCoachingNote = {
      id: 'mn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      playerName: targetPlayer,
      category: targetPlayer ? (initialCategory || 'work_on') : 'team',
      text: rawText,
      minute,
      half,
      position: pos || undefined,
      authorName: ctx.getAuthorName ? ctx.getAuthorName() : undefined,
      createdAt: Date.now()
    };
    ctx.onSaveNote(note);
    close();
  };

  syncMeta();
  backdrop.classList.add('open');
  if (!readOnly && typeof window !== 'undefined' && window.innerWidth > 768) {
    setTimeout(() => textEl.focus(), 40);
  }
}

export function renderMatchNotesFeedView(params: {
  containerEl: HTMLElement | null;
  notes: MatchCoachingNote[];
  isReadOnly: boolean;
  onAddNote: () => void;
  onEditPlayerNote: (playerName: string, pos?: string) => void;
  onDeleteNote: (noteId: string) => void;
}): void {
  const { containerEl, notes, isReadOnly, onAddNote, onEditPlayerNote, onDeleteNote } = params;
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
                  (isReadOnly ? '' : '<button type="button" class="gd-note-del-btn" data-del-id="' + escapeHtml(n.id) + '" aria-label="Delete note">&times;</button>') +
                '</div>' +
                '<div class="gd-note-feed-text">' + escapeHtml(n.text) + '</div>' +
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
  containerEl.querySelectorAll<HTMLButtonElement>('[data-open-player]').forEach(btn => {
    btn.onclick = () => onEditPlayerNote(btn.dataset.openPlayer || '', btn.dataset.openPos || '');
  });
  containerEl.querySelectorAll<HTMLButtonElement>('.gd-note-del-btn').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.delId || '';
      if (id) onDeleteNote(id);
    };
  });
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
