import { SCRIMMAGE_FORMATIONS, SCRIMMAGE_PINNY_PALETTES } from '../../shared/constants.ts';
import type { FormationSlot, PlayerRecord, SessionPart } from '../../shared/contracts.ts';
import { normalizePlayerPosToken, parseSingleRosterEntry } from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { bindScrimmageDragDropEvents } from './scrimmageDragDrop.ts';
import {
  assignPlayerToMatchingScrimmageSlot,
  buildDefaultScrimmageSlots,
  ensureScrimmagePartState,
  getScrimmagePinnyPalette,
  getScrimmagePoolPlayers,
  renderScrimmageSidePitchHtml
} from './scrimmageHelpers.ts';

export interface ScrimmageBoardContext {
  activeTeamName: string;
  rosterPlayers: Array<PlayerRecord & Record<string, any>>;
  getCurrentSessionParts: () => Array<SessionPart & Record<string, any>>;
  getSelectedBenchPlayer: () => string | null;
  setSelectedBenchPlayer: (name: string | null) => void;
  getSelectedBenchPartIdx: () => number;
  setSelectedBenchPartIdx: (idx: number) => void;
  openTrialPlayerModal?: (partIdx: number) => void;
  openClubCallUpModal?: (mode: string, partIdx: number) => void;
  syncMasterRosterToGameDay: () => void;
  markSessionDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: Record<string, unknown>) => void | Promise<void>;
  renderRoster: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  scrimmageEditUnlocked?: boolean;
  onToggleScrimmageEditMode?: (unlocked: boolean) => void;
  onSaveScrimmageLineupOnly?: () => void;
  openLargeScrimmageField?: (partIdx: number, side: 'navy' | 'white') => void;
  showToast: (msg: string) => void;
}

export function moveScrimmagePlayerToBench(
  part: (SessionPart & Record<string, any>) | null | undefined,
  playerName: string
): void {
  if (!part || !playerName) return;
  part.scrimmageNavy = (part.scrimmageNavy || []).filter((n: string) => n !== playerName);
  part.scrimmageWhite = (part.scrimmageWhite || []).filter((n: string) => n !== playerName);
  (part.scrimmageNavySlots || []).forEach((s: FormationSlot) => {
    if (s.playerName === playerName) s.playerName = '';
  });
  (part.scrimmageWhiteSlots || []).forEach((s: FormationSlot) => {
    if (s.playerName === playerName) s.playerName = '';
  });
}

export function assignScrimmagePlayerToTarget(
  part: (SessionPart & Record<string, any>) | null | undefined,
  targetSide: string,
  playerName: string,
  targetSlotIdx: number | null,
  rosterPlayers: PlayerRecord[],
  markSessionDirty: (dirty: boolean) => void
): void {
  if (!part || !playerName) return;
  const isNavy = targetSide === 'navy';
  if (!Array.isArray(part.scrimmageNavy)) part.scrimmageNavy = [];
  if (!Array.isArray(part.scrimmageWhite)) part.scrimmageWhite = [];
  if (!Array.isArray(part.scrimmageNavySlots)) part.scrimmageNavySlots = [];
  if (!Array.isArray(part.scrimmageWhiteSlots)) part.scrimmageWhiteSlots = [];
  const targetSlots: FormationSlot[] = isNavy ? part.scrimmageNavySlots : part.scrimmageWhiteSlots;
  const displacedPlayer =
    typeof targetSlotIdx === 'number' &&
    targetSlots[targetSlotIdx] &&
    targetSlots[targetSlotIdx].playerName &&
    targetSlots[targetSlotIdx].playerName !== playerName
      ? targetSlots[targetSlotIdx].playerName!
      : '';

  moveScrimmagePlayerToBench(part, playerName);
  if (displacedPlayer) moveScrimmagePlayerToBench(part, displacedPlayer);

  if (isNavy) part.scrimmageNavy.push(playerName);
  else part.scrimmageWhite.push(playerName);

  if (typeof targetSlotIdx === 'number' && targetSlots[targetSlotIdx]) {
    targetSlots[targetSlotIdx].playerName = playerName;
  } else {
    assignPlayerToMatchingScrimmageSlot(targetSlots, playerName, part, rosterPlayers);
  }
  markSessionDirty(true);
}

export function renderScrimmagePanelHtml(
  part: SessionPart & Record<string, any>,
  idx: number,
  isReadOnly: boolean,
  ctx: ScrimmageBoardContext,
  canSaveScrimmageOnly = false
): string {
  const poolPlayers = getScrimmagePoolPlayers(part, ctx.rosterPlayers);
  const availableNamesSet = new Set(poolPlayers.map(p => p.name));
  ensureScrimmagePartState(part, availableNamesSet, ctx.rosterPlayers);

  const navyList = part.scrimmageNavy || [];
  const whiteList = part.scrimmageWhite || [];
  const assignedSet = new Set([...navyList, ...whiteList]);
  const unassignedPool = poolPlayers.filter(p => !assignedSet.has(p.name));
  const selectedPlayer = ctx.getSelectedBenchPlayer();
  const activeBenchPick =
    !isReadOnly &&
    ctx.getSelectedBenchPartIdx() === idx &&
    selectedPlayer &&
    unassignedPool.some(p => p.name === selectedPlayer)
      ? selectedPlayer
      : '';

  const headerActionsHtml = canSaveScrimmageOnly
    ? isReadOnly
      ? '<div style="display:flex;flex-wrap:wrap;gap:6px;" class="no-clean-preview">' +
          '<button type="button" class="btn btn-primary btn-sm toggle-scrimmage-edit-btn" data-part-idx="' + idx + '">&#9998; Rearrange Lineups</button>' +
        '</div>'
      : '<div style="display:flex;flex-wrap:wrap;gap:6px;" class="no-clean-preview">' +
          '<button type="button" class="btn btn-primary btn-sm auto-split-scrimmage-btn" data-part-idx="' + idx + '">Auto-Split &amp; Fill Fields</button>' +
          '<button type="button" class="btn btn-outline btn-sm clear-scrimmage-btn" data-part-idx="' + idx + '">Clear Fields to Bench</button>' +
          '<button type="button" class="btn btn-emerald btn-sm save-scrimmage-lineup-only-btn" data-part-idx="' + idx + '">&#10003; Save Scrimmage Lineup</button>' +
          '<button type="button" class="btn btn-outline btn-sm cancel-scrimmage-edit-btn" data-part-idx="' + idx + '">Done</button>' +
        '</div>'
    : !isReadOnly
      ? '<div style="display:flex;flex-wrap:wrap;gap:6px;" class="no-clean-preview">' +
          '<button type="button" class="btn btn-primary btn-sm auto-split-scrimmage-btn" data-part-idx="' + idx + '">Auto-Split &amp; Fill Fields</button>' +
          '<button type="button" class="btn btn-outline btn-sm clear-scrimmage-btn" data-part-idx="' + idx + '">Clear Fields to Bench</button>' +
        '</div>'
      : '';

  const navyPalette = getScrimmagePinnyPalette(part.scrimmageNavyColor, 'navy');
  const whitePalette = getScrimmagePinnyPalette(part.scrimmageWhiteColor, 'white');
  const navyTitle = (navyPalette.key === 'navy' ? 'NAVY BIBS' : navyPalette.label.toUpperCase()) + ' (' + navyList.length + ')';
  const whiteTitle = (whitePalette.key === 'white' ? 'WHITE / PINNIES' : whitePalette.label.toUpperCase()) + ' (' + whiteList.length + ')';

  return (
    '<div class="scrimmage-builder-panel">' +
      '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">' +
        '<div>' +
          '<span style="font-size:0.84rem;font-weight:900;color:#0A2647;">&#9917; Scrimmage Lineups &amp; Side-by-Side Tactical Fields</span>' +
          (!isReadOnly ? '<div class="no-clean-preview" style="font-size:0.72rem;color:#64748b;">Drag (or tap on iPad/tablet) any bench player onto ' + escapeHtml(navyPalette.label) + ' or ' + escapeHtml(whitePalette.label) + ' field, drag tokens to customize shape, or click a field to open a larger view.</div>' : '') +
        '</div>' +
        headerActionsHtml +
      '</div>' +
      (activeBenchPick
        ? '<div class="no-clean-preview" style="margin-top:8px;background:#eff6ff;border:1px solid #93c5fd;border-radius:9px;padding:7px 11px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:0.76rem;font-weight:800;color:#0A2647;">' +
            '<span>&#128070; Selected: <strong style="color:#1e4e8c;">' + escapeHtml(formatPlayerShortName(activeBenchPick)) + '</strong> — Tap any slot or spot on <strong>' + escapeHtml(navyPalette.label) + '</strong> or <strong>' + escapeHtml(whitePalette.label) + '</strong> field to place</span>' +
            '<button type="button" class="btn btn-outline btn-sm cancel-bench-select-btn" style="padding:2px 8px;font-size:0.7rem;">Cancel</button>' +
          '</div>'
        : '') +
      '<div class="scrimmage-teams-grid">' +
        '<div class="scrimmage-side-box" style="border-top:4px solid ' + escapeHtml(navyPalette.accentColor) + ';">' +
          '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;">' +
            '<span style="font-size:0.82rem;font-weight:900;color:#0A2647;">' + escapeHtml(navyTitle) + '</span>' +
            '<div style="display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;">' +
              (isReadOnly
                ? '<span class="badge badge-navy">' + escapeHtml(part.scrimmageNavyFormation || '4-2-2') + '</span>'
                : '<div class="team-shape-picker no-clean-preview" style="padding:2px 7px;font-size:0.72rem;">' +
                    'Color: <select class="scrimmage-color-select" data-part-idx="' + idx + '" data-side="navy" style="font-size:0.74rem;" aria-label="Team A Pinny Color">' +
                      SCRIMMAGE_PINNY_PALETTES.map(c => '<option value="' + escapeHtml(c.key) + '"' + (navyPalette.key === c.key ? ' selected' : '') + '>' + escapeHtml(c.label) + '</option>').join('') +
                    '</select>' +
                  '</div>' +
                  '<div class="team-shape-picker no-clean-preview" style="padding:2px 7px;font-size:0.72rem;">' +
                    'Shape: <select class="scrimmage-formation-select" data-part-idx="' + idx + '" data-side="navy" style="font-size:0.74rem;">' +
                      SCRIMMAGE_FORMATIONS.map(f => '<option value="' + escapeHtml(f) + '"' + (part.scrimmageNavyFormation === f ? ' selected' : '') + '>' + escapeHtml(f) + '</option>').join('') +
                    '</select>' +
                  '</div>') +
              '<button type="button" class="btn btn-outline btn-sm open-large-scrimmage-btn no-clean-preview" data-part-idx="' + idx + '" data-side="navy" style="padding:2px 7px;font-size:0.7rem;" title="Open larger field view with right-hand roster">&#10530; Larger View</button>' +
            '</div>' +
          '</div>' +
          renderScrimmageSidePitchHtml(idx, 'navy', part.scrimmageNavyFormation || '4-2-2', part.scrimmageNavySlots || [], poolPlayers, isReadOnly, navyPalette.key) +
        '</div>' +
        '<div class="scrimmage-center-bench" data-part-idx="' + idx + '">' +
          '<div style="border-bottom:2px solid #cbd5e1;padding-bottom:6px;display:flex;align-items:center;justify-content:space-between;gap:4px;">' +
            '<span style="font-size:0.78rem;font-weight:900;text-transform:uppercase;color:#0A2647;">Bench / Roster</span>' +
            '<span class="badge badge-emerald">' + unassignedPool.length + ' / ' + poolPlayers.length + '</span>' +
          '</div>' +
          (!isReadOnly
            ? '<div class="no-clean-preview" style="display:flex;flex-direction:column;gap:5px;">' +
                '<div style="display:flex;gap:4px;">' +
                  '<button type="button" class="btn btn-primary btn-sm open-trial-player-modal-btn" data-part-idx="' + idx + '" style="flex:1;font-size:0.7rem;padding:5px 6px;background:#b45309;">+ Trial</button>' +
                  '<button type="button" class="btn btn-outline btn-sm open-scrimmage-callup-btn" data-part-idx="' + idx + '" style="flex:1;font-size:0.7rem;padding:5px 6px;border-color:#0369a1;color:#0369a1;">+ Call-Up</button>' +
                '</div>' +
                '<div style="display:flex;gap:4px;">' +
                  '<input type="text" class="input scrimmage-guest-input" data-part-idx="' + idx + '" placeholder="Quick guest (e.g. Coach Mason)" style="padding:4px 7px;font-size:0.71rem;">' +
                  '<button type="button" class="btn btn-outline btn-sm add-scrimmage-guest-btn" data-part-idx="' + idx + '" style="padding:4px 7px;font-size:0.7rem;white-space:nowrap;" title="Add quick guest or coach to this scrimmage only">+ Guest</button>' +
                '</div>' +
              '</div>' +
              '<div class="no-clean-preview" style="font-size:0.67rem;color:#64748b;line-height:1.3;">Trial, guest &amp; call-up players stay in this session only.</div>'
            : '') +
          '<div style="display:flex;flex-direction:column;gap:5px;flex:1;overflow-y:auto;max-height:330px;padding-right:2px;">' +
            (poolPlayers.length === 0
              ? '<div style="font-size:0.74rem;color:#94a3b8;text-align:center;padding:18px 6px;">Mark players Present below.</div>'
              : unassignedPool.length === 0
                ? '<div style="font-size:0.74rem;color:#64748b;text-align:center;padding:18px 6px;border:1px dashed #cbd5e1;border-radius:8px;">All available players are on a field.</div>'
                : unassignedPool
                    .map(p => {
                      const isPicked = activeBenchPick === p.name;
                      const chipKindClass = p.isCallUp ? ' guest-chip' : p.isTrial ? ' trial-chip' : p.isGuest ? ' guest-chip' : '';
                      const footShort = p.preferredFoot ? (p.preferredFoot === 'Two-Footed' ? '2F' : p.preferredFoot.charAt(0) + 'F') : '';
                      return (
                        '<div class="scrimmage-bench-chip' + chipKindClass + (isPicked ? ' selected-bench-chip' : '') + '"' + (isReadOnly ? '' : ' draggable="true"') + ' data-part-idx="' + idx + '" data-player="' + escapeHtml(p.name) + '" title="' + escapeHtml(p.name) + '">' +
                          '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(formatPlayerShortName(p.name)) + '</span>' +
                          '<div style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;">' +
                            (p.isCallUp ? '<span class="callup-badge" title="' + escapeHtml(p.homeTeam || 'Club Call-Up') + '">CALL-UP</span>' : p.isTrial ? '<span class="trial-badge">TRIAL</span>' : p.isGuest ? '<span class="badge badge-amber" style="font-size:0.58rem;padding:1px 5px;">GUEST</span>' : '') +
                            (footShort ? '<span style="font-size:0.6rem;font-weight:800;background:#e2e8f0;color:#334155;padding:1px 4px;border-radius:4px;" title="Preferred Foot: ' + escapeHtml(p.preferredFoot) + '">' + escapeHtml(footShort) + '</span>' : '') +
                            (p.positions && p.positions.length ? '<span class="pos-pill">' + escapeHtml(p.positions[0]) + '</span>' : '') +
                            (!isReadOnly && p.isGuest && !p.isCallUp ? '<button type="button" class="promote-scrimmage-trial-btn no-clean-preview" data-part-idx="' + idx + '" data-guest-name="' + escapeHtml(p.name) + '" title="Promote to permanent Team Master Roster" style="background:#059669;color:#ffffff;border:none;border-radius:5px;font-weight:800;font-size:0.6rem;cursor:pointer;padding:2px 5px;line-height:1.1;">+ Roster</button>' : '') +
                            (!isReadOnly && p.isGuest ? '<button type="button" class="remove-scrimmage-guest-btn no-clean-preview" data-part-idx="' + idx + '" data-guest-name="' + escapeHtml(p.name) + '" title="Remove from this scrimmage" style="background:none;border:none;color:#b45309;font-weight:900;font-size:0.85rem;cursor:pointer;padding:0 2px;line-height:1;">&times;</button>' : '') +
                          '</div>' +
                        '</div>'
                      );
                    })
                    .join('')) +
          '</div>' +
        '</div>' +
        '<div class="scrimmage-side-box" style="border-top:4px solid ' + escapeHtml(whitePalette.accentColor) + ';">' +
          '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;">' +
            '<span style="font-size:0.82rem;font-weight:900;color:#0f172a;">' + escapeHtml(whiteTitle) + '</span>' +
            '<div style="display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;">' +
              (isReadOnly
                ? '<span class="badge badge-navy" style="background:' + escapeHtml(whitePalette.headerBg) + ';color:' + escapeHtml(whitePalette.headerText) + ';">' + escapeHtml(part.scrimmageWhiteFormation || '4-2-2') + '</span>'
                : '<div class="team-shape-picker no-clean-preview" style="padding:2px 7px;font-size:0.72rem;">' +
                    'Color: <select class="scrimmage-color-select" data-part-idx="' + idx + '" data-side="white" style="font-size:0.74rem;" aria-label="Team B Pinny Color">' +
                      SCRIMMAGE_PINNY_PALETTES.map(c => '<option value="' + escapeHtml(c.key) + '"' + (whitePalette.key === c.key ? ' selected' : '') + '>' + escapeHtml(c.label) + '</option>').join('') +
                    '</select>' +
                  '</div>' +
                  '<div class="team-shape-picker no-clean-preview" style="padding:2px 7px;font-size:0.72rem;">' +
                    'Shape: <select class="scrimmage-formation-select" data-part-idx="' + idx + '" data-side="white" style="font-size:0.74rem;">' +
                      SCRIMMAGE_FORMATIONS.map(f => '<option value="' + escapeHtml(f) + '"' + (part.scrimmageWhiteFormation === f ? ' selected' : '') + '>' + escapeHtml(f) + '</option>').join('') +
                    '</select>' +
                  '</div>') +
              '<button type="button" class="btn btn-outline btn-sm open-large-scrimmage-btn no-clean-preview" data-part-idx="' + idx + '" data-side="white" style="padding:2px 7px;font-size:0.7rem;" title="Open larger field view with right-hand roster">&#10530; Larger View</button>' +
            '</div>' +
          '</div>' +
          renderScrimmageSidePitchHtml(idx, 'white', part.scrimmageWhiteFormation || '4-2-2', part.scrimmageWhiteSlots || [], poolPlayers, isReadOnly, whitePalette.key) +
        '</div>' +
      '</div>' +
    '</div>'
  );
}

export function bindScrimmageBoardEvents(
  container: HTMLElement,
  isReadOnly: boolean,
  ctx: ScrimmageBoardContext
): void {
  const parts = ctx.getCurrentSessionParts();
  const handleAddScrimmageGuest = (pIdx: number, rawInputVal: string) => {
    const part = parts[pIdx];
    if (!part) return;
    const parsed = parseSingleRosterEntry(rawInputVal);
    if (!parsed) return;
    if (!Array.isArray(part.scrimmageGuests)) part.scrimmageGuests = [];
    const pool = getScrimmagePoolPlayers(part, ctx.rosterPlayers);
    if (pool.some(p => p.name.toLowerCase() === parsed.name.toLowerCase())) {
      ctx.showToast(formatPlayerShortName(parsed.name) + ' is already on the scrimmage bench or field.');
      return;
    }
    part.scrimmageGuests.push({ id: 'guest_' + Date.now(), name: parsed.name, positions: parsed.positions || [] });
    ctx.markSessionDirty(true);
    ctx.renderSessionParts();
    ctx.showToast('Added temporary guest "' + formatPlayerShortName(parsed.name) + '" to scrimmage bench (not added to Master Roster).');
  };

  container.querySelectorAll('.add-scrimmage-guest-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const inp = container.querySelector('.scrimmage-guest-input[data-part-idx="' + pIdx + '"]') as HTMLInputElement | null;
      if (inp) handleAddScrimmageGuest(pIdx, inp.value);
    };
  });

  container.querySelectorAll('.scrimmage-guest-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddScrimmageGuest(parseInt(inp.getAttribute('data-part-idx') || '-1', 10), inp.value);
      }
    };
  });

  container.querySelectorAll('.open-trial-player-modal-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      if (typeof ctx.openTrialPlayerModal === 'function') ctx.openTrialPlayerModal(pIdx);
    };
  });

  container.querySelectorAll('.open-scrimmage-callup-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      if (typeof ctx.openClubCallUpModal === 'function') ctx.openClubCallUpModal('scrimmage', pIdx);
    };
  });

  container.querySelectorAll('.promote-scrimmage-trial-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = e => {
      e.stopPropagation();
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const guestName = btn.getAttribute('data-guest-name') || '';
      const part = parts[pIdx];
      if (!part || !guestName) return;
      const guestObj = (part.scrimmageGuests || []).find((g: Record<string, any>) => g && g.name === guestName);
      if (!guestObj) return;
      if (!ctx.rosterPlayers.some(rp => String(rp.name || '').trim().toLowerCase() === guestName.trim().toLowerCase())) {
        ctx.rosterPlayers.push({
          id: 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          name: String(guestObj.name),
          positions: Array.isArray(guestObj.positions) ? [...guestObj.positions] : [],
          preferredFoot: String(guestObj.preferredFoot || ''),
          present: true,
          attendanceStatus: 'present',
          absenceReason: '',
          attendanceHistory: []
        });
        ctx.syncMasterRosterToGameDay();
      }
      part.scrimmageGuests = (part.scrimmageGuests || []).filter((g: Record<string, any>) => g.name !== guestName);
      ctx.markSessionDirty(true);
      ctx.persistCurrentTeamState();
      ctx.renderRoster();
      ctx.renderSessionParts();
      ctx.renderGameRoster();
      ctx.renderGamePitch();
      ctx.showToast('Promoted "' + formatPlayerShortName(guestName) + '" to ' + (ctx.activeTeamName || 'Team') + ' Master Roster & Game Day squad!');
    };
  });

  container.querySelectorAll('.remove-scrimmage-guest-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = e => {
      e.stopPropagation();
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const guestName = btn.getAttribute('data-guest-name') || '';
      const part = parts[pIdx];
      if (!part || !guestName) return;
      part.scrimmageGuests = (part.scrimmageGuests || []).filter((g: Record<string, any>) => g.name !== guestName);
      moveScrimmagePlayerToBench(part, guestName);
      if (ctx.getSelectedBenchPartIdx() === pIdx && ctx.getSelectedBenchPlayer() === guestName) {
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
      }
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Removed temporary player ' + formatPlayerShortName(guestName));
    };
  });

  container.querySelectorAll('.scrimmage-color-select').forEach(node => {
    const sel = node as HTMLSelectElement;
    sel.onchange = () => {
      const pIdx = parseInt(sel.dataset.partIdx || '-1', 10);
      const side = sel.dataset.side === 'white' ? 'white' : 'navy';
      const part = parts[pIdx];
      if (!part) return;
      if (side === 'navy') part.scrimmageNavyColor = sel.value;
      else part.scrimmageWhiteColor = sel.value;
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });

  container.querySelectorAll('.scrimmage-formation-select').forEach(node => {
    const sel = node as HTMLSelectElement;
    sel.onchange = () => {
      const pIdx = parseInt(sel.dataset.partIdx || '-1', 10);
      const side = sel.dataset.side;
      const part = parts[pIdx];
      if (!part) return;
      const nextForm = sel.value;
      if (side === 'navy') {
        part.scrimmageNavyFormation = nextForm;
        part.scrimmageNavySlots = buildDefaultScrimmageSlots(nextForm, 'navy', part.scrimmageNavy || [], part, ctx.rosterPlayers);
      } else {
        part.scrimmageWhiteFormation = nextForm;
        part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(nextForm, 'white', part.scrimmageWhite || [], part, ctx.rosterPlayers);
      }
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });

  container.querySelectorAll('.toggle-scrimmage-edit-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => {
      if (typeof ctx.onToggleScrimmageEditMode === 'function') ctx.onToggleScrimmageEditMode(true);
    };
  });

  container.querySelectorAll('.cancel-scrimmage-edit-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => {
      if (typeof ctx.onToggleScrimmageEditMode === 'function') ctx.onToggleScrimmageEditMode(false);
    };
  });

  container.querySelectorAll('.save-scrimmage-lineup-only-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => {
      if (typeof ctx.onSaveScrimmageLineupOnly === 'function') ctx.onSaveScrimmageLineupOnly();
    };
  });

  container.querySelectorAll('.open-large-scrimmage-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = e => {
      e.stopPropagation();
      const pIdx = parseInt(node.getAttribute('data-part-idx') || '-1', 10);
      const side = (node.getAttribute('data-side') === 'white' ? 'white' : 'navy') as 'navy' | 'white';
      if (typeof ctx.openLargeScrimmageField === 'function') {
        ctx.openLargeScrimmageField(pIdx, side);
      }
    };
  });

  if (isReadOnly) {
    container.querySelectorAll('.scrimmage-pitch').forEach(node => {
      const pitchEl = node as HTMLElement;
      pitchEl.style.cursor = 'pointer';
      pitchEl.onclick = e => {
        const target = e.target as HTMLElement | null;
        if (target && target.closest('.scrimmage-pitch-token')) return;
        const pIdx = parseInt(pitchEl.getAttribute('data-part-idx') || '-1', 10);
        const side = (pitchEl.getAttribute('data-side') === 'white' ? 'white' : 'navy') as 'navy' | 'white';
        if (typeof ctx.openLargeScrimmageField === 'function') {
          ctx.openLargeScrimmageField(pIdx, side);
        }
      };
    });
    return;
  }

  bindScrimmageDragDropEvents(container, ctx, {
    moveToBench: moveScrimmagePlayerToBench,
    assignToTarget: assignScrimmagePlayerToTarget
  });

  container.querySelectorAll('.auto-split-scrimmage-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.dataset.partIdx || '-1', 10);
      const part = parts[pIdx];
      if (!part) return;
      const poolPlayers = getScrimmagePoolPlayers(part, ctx.rosterPlayers);
      if (poolPlayers.length === 0) {
        ctx.showToast('Mark at least 2 players Present below or add temporary + Guest players first.');
        return;
      }
      const sortedByPrimaryPos = [...poolPlayers].sort((a, b) => {
        const posA = normalizePlayerPosToken((a.positions && a.positions[0]) || '') || 'ZZ';
        const posB = normalizePlayerPosToken((b.positions && b.positions[0]) || '') || 'ZZ';
        return posA.localeCompare(posB);
      });
      const navy: string[] = [];
      const white: string[] = [];
      sortedByPrimaryPos.forEach((pl, i) => {
        if (i % 2 === 0) navy.push(pl.name);
        else white.push(pl.name);
      });
      part.scrimmageNavy = navy;
      part.scrimmageWhite = white;
      part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-2-2', 'navy', navy, part, ctx.rosterPlayers);
      part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-2-2', 'white', white, part, ctx.rosterPlayers);
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Auto-split & matched players to their positions on Navy (' + navy.length + ') & White (' + white.length + ')!');
    };
  });

  container.querySelectorAll('.clear-scrimmage-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.dataset.partIdx || '-1', 10);
      const part = parts[pIdx];
      if (!part) return;
      part.scrimmageNavy = [];
      part.scrimmageWhite = [];
      part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-2-2', 'navy', [], part, ctx.rosterPlayers);
      part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-2-2', 'white', [], part, ctx.rosterPlayers);
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Cleared both fields back to the center bench.');
    };
  });
}
