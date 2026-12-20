import type { PlayerRecord } from '../../shared/contracts.ts';
import {
  getFitnessStatusLabel,
  getPlayerReviewReadiness,
  isTrainOnlyPlayer,
  isTrainOnlyPositionToken,
  mapPositionToColumnKey,
  normalizePlayerAttendanceModel,
  resolveRubricRoleFromPositions
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName, validateAndFormatDob } from '../../shared/utils/text.ts';
import { openPositionMultiSelectMenu } from './positionMultiSelect.ts';
import { renderMasterRosterTableHtml } from './rosterCardRenderer.ts';
import { refreshRosterReportIfActive } from './rosterSubTabs.ts';

export type MasterRosterSortKey = 'name' | 'jersey' | 'position' | 'school' | 'dob' | 'grade';

export interface RosterViewContext {
  rosterPlayers: Array<PlayerRecord & Record<string, any>>;
  getRosterPlayers?: () => Array<PlayerRecord & Record<string, any>>;
  activeTeamName: string;
  masterRosterStatusFilter: string;
  masterRosterPosFilter?: string;
  masterRosterSortBy?: MasterRosterSortKey;
  masterRosterSortDir?: 'asc' | 'desc';
  currentUserRole?: string;
  isSessionReadOnlyView: boolean;
  deletedPlayerIds: Record<string, number>;
  canManageMasterRosterDeletes: () => boolean;
  onSortChange?: (sortBy: MasterRosterSortKey) => void;
  syncLiveSessionAttendanceSnapshot: () => void;
  markSessionDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: Record<string, unknown>) => void | Promise<void>;
  renderRoster: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  syncMasterRosterToGameDay: (opts?: { removedNames?: string[] }) => void;
  openPlayerAttendanceModal: (playerIdx: number, tab?: string, focusId?: string, returnTab?: string) => void;
  showToast: (msg: string) => void;
}

const POSITION_ORDER: Record<string, number> = {
  GK: 1,
  CB: 2,
  WB: 3,
  CM: 4,
  AM: 5,
  ST: 6,
  UNASSIGNED: 99
};

function parseGradeSortRank(rawGrade: unknown): { num: number | null; text: string } {
  const txt = String(rawGrade || '').trim();
  if (!txt) return { num: null, text: '' };
  if (/^k(indergarten)?$/i.test(txt)) return { num: 0, text: txt.toLowerCase() };
  const m = txt.match(/(\d+)/);
  return { num: m ? parseInt(m[1], 10) : null, text: txt.toLowerCase() };
}

export function renderRosterView(ctx: RosterViewContext): void {
  const {
    rosterPlayers,
    getRosterPlayers,
    masterRosterPosFilter = 'ALL',
    masterRosterSortBy = 'name',
    masterRosterSortDir = 'asc',
    currentUserRole = '',
    isSessionReadOnlyView,
    deletedPlayerIds,
    canManageMasterRosterDeletes,
    onSortChange,
    syncLiveSessionAttendanceSnapshot,
    markSessionDirty,
    persistCurrentTeamState,
    renderRoster,
    renderSessionParts,
    renderGameRoster,
    renderGamePitch,
    syncMasterRosterToGameDay,
    openPlayerAttendanceModal,
    showToast
  } = ctx;

  rosterPlayers.forEach(normalizePlayerAttendanceModel);
  const grid = document.getElementById('rosterGrid');
  const masterGrid = document.getElementById('masterRosterGrid');
  const presentCount = rosterPlayers.filter(p => p.attendanceStatus === 'present').length;
  const absentCount = rosterPlayers.filter(p => p.attendanceStatus !== 'present').length;
  const isPlayerRole = currentUserRole === 'Player';
  const canDeleteMasterPlayers = canManageMasterRosterDeletes();

  ['rosterInlineAddPlayerBtn', 'stickyOpenAddPlayerBtn'].forEach(btnId => {
    const el = document.getElementById(btnId);
    if (el) el.style.display = isPlayerRole ? 'none' : '';
  });

  const posFilterEl = document.getElementById('masterRosterPosFilterSelect') as HTMLSelectElement | null;
  if (posFilterEl) posFilterEl.value = masterRosterPosFilter || 'ALL';
  const sortSelectEl = document.getElementById('masterRosterSortSelect') as HTMLSelectElement | null;
  if (sortSelectEl) sortSelectEl.value = masterRosterSortBy || 'name';

  const readinessByPlayer = rosterPlayers.map(getPlayerReviewReadiness);
  const reviewedCount = readinessByPlayer.filter(r => r.hasAnyReview).length;

  const reviewProgressChip = document.getElementById('masterRosterReviewProgressChip');
  if (reviewProgressChip) {
    reviewProgressChip.textContent = reviewedCount + '/' + rosterPlayers.length + ' Reviewed';
    reviewProgressChip.className = 'badge ' + (rosterPlayers.length > 0 && reviewedCount === rosterPlayers.length ? 'badge-emerald' : 'badge-navy');
  }

  const summaryEl = document.getElementById('rosterSummaryText');
  const masterSummaryEl = document.getElementById('masterRosterSummaryText');
  if (summaryEl) {
    summaryEl.textContent =
      presentCount + ' Present • ' + absentCount + ' Not Present (Not Present players auto-filtered out of Scrimmage Lineups)';
  }
  if (masterSummaryEl) {
    masterSummaryEl.textContent =
      rosterPlayers.length +
      ' Player' +
      (rosterPlayers.length === 1 ? '' : 's') +
      (!canDeleteMasterPlayers ? ' • Protected' : '');
  }

  if (grid) {
    grid.innerHTML = rosterPlayers
      .map((p, idx) => {
        const isPresent = (p.attendanceStatus || 'present') === 'present';
        const isTrainOnly = isTrainOnlyPlayer(p);
        const cleanPos = Array.isArray(p.positions) ? p.positions.filter((pos: string) => !isTrainOnlyPositionToken(pos)) : [];
        return (
          '<div class="roster-att-card ' + (isPresent ? 'is-present' : 'is-absent') + '">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
              '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                '<span class="roster-att-name" title="' + escapeHtml(p.name) + '">' + escapeHtml(formatPlayerShortName(p.name)) + '</span>' +
                (isTrainOnly ? '<span class="badge badge-amber" style="font-size:0.56rem;padding:1px 5px;">TRAIN ONLY</span>' : '') +
                (cleanPos.length ? '<span class="pos-pill">' + escapeHtml(cleanPos.join('/')) + '</span>' : '') +
              '</div>' +
              '<div style="display:flex;align-items:center;gap:5px;">' +
                '<button type="button" class="att-toggle-btn session-att-present-btn' + (isPresent ? ' present-active' : '') + '" data-idx="' + idx + '" title="Present">&#10003;</button>' +
                '<button type="button" class="att-toggle-btn session-att-absent-btn' + (!isPresent ? ' absent-active' : '') + '" data-idx="' + idx + '" title="Not Present">&#10005;</button>' +
              '</div>' +
            '</div>' +
            (!isPresent
              ? '<input type="text" class="input session-absence-reason-input" data-idx="' + idx + '" value="' + escapeHtml(p.absenceReason || '') + '" placeholder="Absence reason (e.g. Injured, Sick, Family Trip)..." style="padding:5px 8px;font-size:0.75rem;" />'
              : '') +
          '</div>'
        );
      })
      .join('');
  }

  if (masterGrid) {
    masterGrid.style.display = 'block';

    const searchInp = document.getElementById('masterRosterSearchInput') as HTMLInputElement | null;
    const query = (searchInp ? searchInp.value : '').trim().toLowerCase();

    const filteredRows: Array<{
      player: PlayerRecord & Record<string, any>;
      idx: number;
      readiness: ReturnType<typeof getPlayerReviewReadiness>;
      colKey: string;
    }> = [];

    rosterPlayers.forEach((p, idx) => {
      const readiness = readinessByPlayer[idx];
      const colKey = mapPositionToColumnKey(p.positions);
      if (masterRosterPosFilter && masterRosterPosFilter !== 'ALL' && colKey !== masterRosterPosFilter) return;

      if (query) {
        const dobFmt = p.dob ? validateAndFormatDob(p.dob).formatted : '';
        const hay = [
          p.name,
          p.jerseyNumber ? '#' + p.jerseyNumber : '',
          p.preferredFoot || '',
          p.school || '',
          p.grade || '',
          dobFmt || p.dob || '',
          getFitnessStatusLabel(p.fitnessStatus || 'fit'),
          readiness.label,
          isTrainOnlyPlayer(p) ? 'train only' : '',
          ...(Array.isArray(p.positions) ? p.positions : [])
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(query)) return;
      }
      filteredRows.push({ player: p, idx, readiness, colKey });
    });

    const dirSign = masterRosterSortDir === 'desc' ? -1 : 1;
    filteredRows.sort((a, b) => {
      const pa = a.player;
      const pb = b.player;
      let cmp = 0;

      if (masterRosterSortBy === 'jersey') {
        const ja = pa.jerseyNumber ? parseInt(String(pa.jerseyNumber).replace(/\D/g, ''), 10) : Number.NaN;
        const jb = pb.jerseyNumber ? parseInt(String(pb.jerseyNumber).replace(/\D/g, ''), 10) : Number.NaN;
        const aMissing = !Number.isFinite(ja);
        const bMissing = !Number.isFinite(jb);
        if (aMissing && !bMissing) return 1;
        if (!aMissing && bMissing) return -1;
        if (!aMissing && !bMissing && ja !== jb) cmp = ja - jb;
      } else if (masterRosterSortBy === 'position') {
        const ra = POSITION_ORDER[a.colKey] || 99;
        const rb = POSITION_ORDER[b.colKey] || 99;
        if (ra !== rb) cmp = ra - rb;
        else {
          const sa = Array.isArray(pa.positions) ? pa.positions.join('/') : '';
          const sb = Array.isArray(pb.positions) ? pb.positions.join('/') : '';
          cmp = sa.localeCompare(sb);
        }
      } else if (masterRosterSortBy === 'school') {
        const sa = String(pa.school || '').trim().toLowerCase();
        const sb = String(pb.school || '').trim().toLowerCase();
        if (!sa && sb) return 1;
        if (sa && !sb) return -1;
        cmp = sa.localeCompare(sb);
      } else if (masterRosterSortBy === 'dob') {
        const da = String(pa.dob || '').trim();
        const db = String(pb.dob || '').trim();
        if (!da && db) return 1;
        if (da && !db) return -1;
        cmp = da.localeCompare(db);
      } else if (masterRosterSortBy === 'grade') {
        const ga = parseGradeSortRank(pa.grade);
        const gb = parseGradeSortRank(pb.grade);
        if (!ga.text && gb.text) return 1;
        if (ga.text && !gb.text) return -1;
        if (ga.num !== null && gb.num !== null && ga.num !== gb.num) cmp = ga.num - gb.num;
        else cmp = ga.text.localeCompare(gb.text);
      } else {
        cmp = String(pa.name || '').localeCompare(String(pb.name || ''));
      }

      if (cmp === 0) {
        cmp = String(pa.name || '').localeCompare(String(pb.name || ''));
      }
      return cmp * dirSign;
    });

    masterGrid.innerHTML = renderMasterRosterTableHtml({
      rows: filteredRows,
      sortBy: masterRosterSortBy,
      sortDir: masterRosterSortDir,
      isPlayerRole,
      isTeamManager: currentUserRole === 'Team Manager',
      canDeleteMasterPlayers
    });

    masterGrid.querySelectorAll('.roster-sort-hdr-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const key = (btn.getAttribute('data-sort-by') || 'name') as MasterRosterSortKey;
        if (typeof onSortChange === 'function') onSortChange(key);
      };
    });

    masterGrid.querySelectorAll<HTMLElement>('.roster-bar-row[data-player-idx]').forEach(rowEl => {
      rowEl.addEventListener('click', e => {
        const target = e.target as HTMLElement | null;
        if (target && target.closest('button, select, input, a')) return;
        const pIdx = parseInt(rowEl.getAttribute('data-player-idx') || '-1', 10);
        if (pIdx >= 0) openPlayerAttendanceModal(pIdx, 'profile', undefined, 'roster');
      });
    });
  }

  document.querySelectorAll('.session-att-present-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const i = parseInt(btn.dataset.idx || '-1', 10);
      const p = rosterPlayers[i];
      if (!p) return;
      p.attendanceStatus = 'present';
      p.present = true;
      p.absenceReason = '';
      p.updatedAt = Date.now();
      syncLiveSessionAttendanceSnapshot();
      if (!isSessionReadOnlyView) markSessionDirty(true);
      persistCurrentTeamState();
      renderRoster();
      renderSessionParts();
    };
  });

  document.querySelectorAll('.session-att-absent-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const i = parseInt(btn.dataset.idx || '-1', 10);
      const p = rosterPlayers[i];
      if (!p) return;
      (p as Record<string, any>).attendanceStatus = 'unexcused';
      p.present = false;
      p.updatedAt = Date.now();
      syncLiveSessionAttendanceSnapshot();
      if (!isSessionReadOnlyView) markSessionDirty(true);
      persistCurrentTeamState();
      renderRoster();
      renderSessionParts();
      const reasonInput = document.querySelector('.session-absence-reason-input[data-idx="' + i + '"]') as HTMLInputElement | null;
      if (reasonInput) reasonInput.focus();
    };
  });

  document.querySelectorAll('.session-absence-reason-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.onchange = () => {
      const i = parseInt(inp.dataset.idx || '-1', 10);
      if (rosterPlayers[i]) {
        rosterPlayers[i].absenceReason = inp.value.trim();
        rosterPlayers[i].updatedAt = Date.now();
        syncLiveSessionAttendanceSnapshot();
        if (!isSessionReadOnlyView) markSessionDirty(true);
        persistCurrentTeamState();
      }
    };
  });

  document.querySelectorAll('.open-player-att-profile-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => openPlayerAttendanceModal(parseInt(btn.dataset.idx || '-1', 10), 'profile', undefined, 'roster');
  });

  document.querySelectorAll('.open-player-att-badge-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => openPlayerAttendanceModal(parseInt(btn.dataset.idx || '-1', 10), 'attendance', undefined, 'roster');
  });

  document.querySelectorAll('.open-player-review-badge-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => openPlayerAttendanceModal(parseInt(btn.dataset.idx || '-1', 10), 'reviews', undefined, 'roster');
  });

  document.querySelectorAll('.edit-roster-jersey-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => openPlayerAttendanceModal(parseInt(btn.dataset.idx || '-1', 10), 'profile', 'profileEditJerseyInput', 'roster');
  });

  document.querySelectorAll('.remove-roster-player-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      if (!canManageMasterRosterDeletes()) {
        showToast('Only Head Coaches and Club Admins can remove players from the Master Roster.');
        return;
      }
      const idx = parseInt(btn.dataset.idx || '-1', 10);
      const removed = rosterPlayers[idx];
      if (!removed) return;
      const delTs = Date.now();
      if (removed.id) deletedPlayerIds[String(removed.id)] = delTs;
      const rNameKey = String(removed.name || '').trim().toLowerCase();
      if (rNameKey) deletedPlayerIds['name:' + rNameKey] = delTs;
      rosterPlayers.splice(idx, 1);
      syncMasterRosterToGameDay({ removedNames: [removed.name] });
      persistCurrentTeamState({ immediate: true });
      renderRoster();
      renderSessionParts();
      renderGameRoster();
      renderGamePitch();
      showToast('Removed ' + removed.name + ' from Roster & Game Day squad');
    };
  });

  document.querySelectorAll('.edit-roster-pos-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = e => {
      e.stopPropagation();
      if (isPlayerRole) return;
      const i = parseInt(btn.dataset.idx || '-1', 10);
      const player = rosterPlayers[i];
      if (!player) return;
      const targetId = player.id ? String(player.id) : '';
      const targetNameLower = String(player.name || '').trim().toLowerCase();
      const findLivePlayer = () => {
        const list = typeof getRosterPlayers === 'function' ? getRosterPlayers() : rosterPlayers;
        if (!Array.isArray(list)) return player;
        return (
          (targetId ? list.find(p => p && String(p.id || '') === targetId) : undefined) ||
          (targetNameLower ? list.find(p => p && String(p.name || '').trim().toLowerCase() === targetNameLower) : undefined) ||
          list[i] ||
          player
        );
      };
      const cleanSelected = (Array.isArray(player.positions) ? player.positions : []).filter(
        (pos: string) => !isTrainOnlyPositionToken(pos)
      );
      const existingPrimary = cleanSelected[0] ? [cleanSelected[0]] : [];
      const preservedSecondaries = cleanSelected.slice(1);
      const mergeWithSecondaries = (picked: string[]) => {
        const nextPrimary = picked[0] ? String(picked[0]).trim().toUpperCase() : '';
        return nextPrimary
          ? [nextPrimary, ...preservedSecondaries.filter(p => p !== nextPrimary)]
          : [...preservedSecondaries];
      };
      let latestPrimaryPick = [...existingPrimary];
      let changed = false;
      let committedOnDone = false;
      const commitPositions = (nextPos: string[], showConfirmation: boolean) => {
        const livePlayer = findLivePlayer();
        const stamp = Date.now();
        livePlayer.positions = [...nextPos];
        livePlayer.positionsUpdatedAt = stamp;
        livePlayer.rubricRole = resolveRubricRoleFromPositions(nextPos);
        livePlayer.updatedAt = stamp;
        syncMasterRosterToGameDay();
        persistCurrentTeamState({ immediate: true });
        renderRoster();
        renderGameRoster();
        renderGamePitch();
        if (showConfirmation) {
          const shortName = formatPlayerShortName(livePlayer.name);
          showToast('Saved primary position for ' + shortName + (nextPos[0] ? ': ' + nextPos[0] : ' (Cleared)'));
        }
      };
      openPositionMultiSelectMenu({
        anchorBtn: btn,
        title: formatPlayerShortName(player.name) + ' • Primary Position',
        selected: existingPrimary,
        maxSelections: 1,
        onChange: nextPick => {
          changed = true;
          latestPrimaryPick = [...nextPick];
          const labelSpan = btn.querySelector('.pos-dd-inline-label');
          const nextPrimary = nextPick[0] || '';
          if (labelSpan) labelSpan.textContent = nextPrimary || (isTrainOnlyPlayer(player) ? 'Train Only' : 'Unassigned');
          btn.classList.toggle('is-empty', !nextPrimary);
        },
        onDone: finalPick => {
          committedOnDone = true;
          latestPrimaryPick = [...finalPick];
          const merged = mergeWithSecondaries(finalPick);
          if (changed || merged.join('|') !== cleanSelected.join('|')) {
            commitPositions(merged, true);
          }
        },
        onClose: () => {
          if (changed && !committedOnDone) commitPositions(mergeWithSecondaries(latestPrimaryPick), false);
        }
      });
    };
  });
  refreshRosterReportIfActive();
}
