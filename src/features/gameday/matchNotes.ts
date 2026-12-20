import type { MatchCoachingNote, MatchNoteCategory } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { formatClockSeconds } from './clock.ts';
import { isGameDayReadOnly } from './gamedayBannerUi.ts';
import { detectMentionedPlayers, getNoteAssociatedPlayers } from './playerNameMatcher.ts';
export {
  formatMatchNotesForTrainingSignals,
  renderMatchNotesFeedView,
  renderPlayerMatchNotesHistoryHtml
} from './matchNotesFeed.ts';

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

let activeSpeechRec: { stop: () => void } | null = null;

function stopActiveDictation(btnEl?: HTMLButtonElement | null): void {
  if (activeSpeechRec) {
    try { activeSpeechRec.stop(); } catch { /* ignore */ }
    activeSpeechRec = null;
  }
  const btn = btnEl || (typeof document !== 'undefined' ? (document.getElementById('matchNoteDictateBtn') as HTMLButtonElement | null) : null);
  if (btn) {
    btn.classList.remove('is-listening');
    btn.innerHTML = '&#127908; Dictate';
    btn.setAttribute('aria-pressed', 'false');
  }
}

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
  return notes.filter(n => getNoteAssociatedPlayers(n).some(p => p.toLowerCase() === key)).length;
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
        '<div class="gd-note-label-row">' +
          '<label class="gd-note-field-label" for="matchNoteTextInput">Note</label>' +
          '<button type="button" class="gd-note-dictate-btn" id="matchNoteDictateBtn" aria-pressed="false" title="Dictate note with voice">&#127908; Dictate</button>' +
        '</div>' +
        '<textarea id="matchNoteTextInput" class="textarea gd-note-textarea" rows="4" placeholder="Write or dictate a note about this player or the whole team..."></textarea>' +
        '<div id="matchNoteEditHint" class="gd-note-edit-hint" style="display:none;"></div>' +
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
  initialCategory?: MatchNoteCategory,
  editingNoteId?: string
): void {
  if (typeof document === 'undefined') return;
  const backdrop = ensureModalEl();
  const sel = document.getElementById('matchNotePlayerSelect') as HTMLSelectElement;
  const titleEl = document.getElementById('matchNoteModalTitle') as HTMLElement;
  const metaLine = document.getElementById('matchNoteMetaLine') as HTMLElement;
  const textEl = document.getElementById('matchNoteTextInput') as HTMLTextAreaElement;
  const editHint = document.getElementById('matchNoteEditHint') as HTMLElement;
  const dictateBtn = document.getElementById('matchNoteDictateBtn') as HTMLButtonElement | null;
  const existingWrap = document.getElementById('matchNoteExistingWrap') as HTMLElement;
  const saveBtn = document.getElementById('matchNoteSaveBtn') as HTMLButtonElement;
  const cancelBtn = document.getElementById('matchNoteCancelBtn') as HTMLButtonElement;
  const closeBtn = document.getElementById('matchNoteCloseBtn') as HTMLButtonElement;
  stopActiveDictation(dictateBtn);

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
  let currentEditNote: MatchCoachingNote | null = editingNoteId
    ? (ctx.getGameMatchNotes() || []).find(n => n && n.id === editingNoteId) || null
    : null;
  const effectiveInitialName = currentEditNote ? String(currentEditNote.playerName || '').trim() : cleanInitialName;
  sel.value = effectiveInitialName;
  sel.disabled = readOnly;

  const syncEditChrome = () => {
    if (currentEditNote) {
      titleEl.textContent = 'Edit Match Note';
      saveBtn.textContent = 'Update Note';
      editHint.style.display = 'flex';
      editHint.innerHTML =
        '<span>Editing H' + (currentEditNote.half || 1) + ' ' + escapeHtml(currentEditNote.minute) + ' note</span>' +
        '<button type="button" class="gd-note-cancel-edit-btn" id="matchNoteCancelEditBtn">New Note</button>';
      document.getElementById('matchNoteCancelEditBtn')?.addEventListener('click', () => {
        currentEditNote = null;
        textEl.value = '';
        syncEditChrome();
        syncMeta();
        textEl.focus();
      });
    } else {
      titleEl.textContent = 'Live Match Note';
      saveBtn.textContent = 'Save Note';
      editHint.style.display = 'none';
      editHint.innerHTML = '';
    }
  };

  const syncMeta = () => {
    const pName = sel.value;
    const pos = pName ? (pName === cleanInitialName && initialPos ? initialPos : getCurrentPositionForPlayer(pName, ctx.getGameLineups(), half)) : '';
    metaLine.textContent = currentEditNote
      ? 'H' + (currentEditNote.half || 1) + ' • ' + currentEditNote.minute + (currentEditNote.position ? ' • ' + currentEditNote.position : '')
      : 'H' + half + ' • ' + minute + (pos ? ' • ' + pos : '');
    const existing = (ctx.getGameMatchNotes() || []).filter(n =>
      pName ? String(n.playerName || '').toLowerCase() === pName.toLowerCase() : !n.playerName
    );
    if (existing.length > 0) {
      existingWrap.style.display = 'block';
      existingWrap.innerHTML =
        '<div class="gd-note-field-label">Logged This Game (' + existing.length + ')</div>' +
        existing.slice(0, 5).map(n =>
          '<div class="gd-note-mini-item' + (currentEditNote?.id === n.id ? ' is-editing' : '') + '">' +
            '<span class="gd-note-mini-time">H' + (n.half || 1) + ' ' + escapeHtml(n.minute) + '</span>' +
            '<span class="gd-note-mini-text">' + escapeHtml(n.text) + '</span>' +
            (readOnly
              ? ''
              : '<button type="button" class="gd-note-edit-btn" data-edit-id="' + escapeHtml(n.id) + '" aria-label="Edit note">Edit</button>') +
            (readOnly || !ctx.onDeleteNote
              ? ''
              : '<button type="button" class="gd-note-del-btn" data-del-id="' + escapeHtml(n.id) + '" aria-label="Delete note">&times;</button>') +
          '</div>'
        ).join('');
      existingWrap.querySelectorAll<HTMLButtonElement>('.gd-note-edit-btn').forEach(btn => {
        btn.onclick = () => {
          const id = btn.dataset.editId || '';
          const target = (ctx.getGameMatchNotes() || []).find(item => item && item.id === id);
          if (!target) return;
          currentEditNote = target;
          sel.value = target.playerName || '';
          textEl.value = target.text || '';
          syncEditChrome();
          syncMeta();
          textEl.focus();
        };
      });
      existingWrap.querySelectorAll<HTMLButtonElement>('.gd-note-del-btn').forEach(btn => {
        btn.onclick = () => {
          const id = btn.dataset.delId || '';
          if (id && ctx.onDeleteNote) {
            if (currentEditNote?.id === id) {
              currentEditNote = null;
              textEl.value = '';
              syncEditChrome();
            }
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

  textEl.value = currentEditNote ? (currentEditNote.text || '') : '';
  textEl.disabled = readOnly;
  saveBtn.style.display = readOnly ? 'none' : '';
  if (dictateBtn) {
    const winAny = window as any;
    const SpeechRecCtor = winAny.SpeechRecognition || winAny.webkitSpeechRecognition;
    dictateBtn.style.display = readOnly || !SpeechRecCtor ? 'none' : 'inline-flex';
    dictateBtn.onclick = () => {
      if (activeSpeechRec) {
        stopActiveDictation(dictateBtn);
        return;
      }
      if (!SpeechRecCtor) {
        ctx.showToast?.('Voice dictation is not supported on this browser.');
        return;
      }
      try {
        const rec = new SpeechRecCtor();
        rec.lang = 'en-US';
        rec.interimResults = false;
        rec.continuous = false;
        activeSpeechRec = rec;
        dictateBtn.classList.add('is-listening');
        dictateBtn.innerHTML = '&#9632; Listening…';
        dictateBtn.setAttribute('aria-pressed', 'true');
        rec.onresult = (ev: any) => {
          const transcript = String(ev?.results?.[0]?.[0]?.transcript || '').trim();
          if (transcript) {
            const prev = textEl.value.trim();
            textEl.value = prev ? prev + ' ' + transcript : transcript;
            textEl.focus();
          }
        };
        rec.onerror = () => {
          stopActiveDictation(dictateBtn);
          ctx.showToast?.('Could not capture voice note. Try again or type directly.');
        };
        rec.onend = () => stopActiveDictation(dictateBtn);
        rec.start();
      } catch {
        stopActiveDictation(dictateBtn);
        ctx.showToast?.('Voice dictation could not start on this device.');
      }
    };
  }
  sel.onchange = () => {
    syncMeta();
  };

  const close = () => {
    stopActiveDictation(dictateBtn);
    backdrop.classList.remove('open');
  };
  cancelBtn.onclick = close;
  closeBtn.onclick = close;
  backdrop.onclick = e => {
    if (e.target === backdrop) close();
  };
  saveBtn.onclick = () => {
    const rawText = textEl.value.trim();
    if (!rawText) {
      ctx.showToast?.('Write or dictate a short note first.');
      textEl.focus();
      return;
    }
    const mentioned = detectMentionedPlayers(rawText, ctx.getRosterPlayers());
    const explicit = sel.value;
    const allTagged = Array.from(new Set([explicit, ...mentioned].filter(Boolean)));
    const targetPlayer = explicit || mentioned[0] || '';
    const pos = targetPlayer
      ? (targetPlayer === cleanInitialName && initialPos ? initialPos : getCurrentPositionForPlayer(targetPlayer, ctx.getGameLineups(), half))
      : '';
    const note: MatchCoachingNote = currentEditNote
      ? {
          ...currentEditNote,
          playerName: targetPlayer,
          playerNames: allTagged.length ? allTagged : undefined,
          category: targetPlayer ? (currentEditNote.category === 'team' ? 'work_on' : currentEditNote.category || 'work_on') : 'team',
          text: rawText,
          needsTranscript: false,
          position: targetPlayer ? (pos || currentEditNote.position || undefined) : undefined
        }
      : {
          id: 'mn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          playerName: targetPlayer,
          playerNames: allTagged.length ? allTagged : undefined,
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

  syncEditChrome();
  syncMeta();
  backdrop.classList.add('open');
  if (!readOnly && typeof window !== 'undefined' && window.innerWidth > 768) {
    setTimeout(() => textEl.focus(), 40);
  }
}

