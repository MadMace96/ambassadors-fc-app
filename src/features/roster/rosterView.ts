import { POSITION_COLUMNS } from '../../shared/constants.ts';
import type { PlayerRecord } from '../../shared/contracts.ts';
import {
  getFitnessStatusLabel,
  getPlayerReviewReadiness,
  isTrainOnlyPlayer,
  isTrainOnlyPositionToken,
  mapPositionToColumnKey,
  normalizePlayerAttendanceModel
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName, validateAndFormatDob } from '../../shared/utils/text.ts';

export type MasterRosterSortKey = 'name' | 'jersey' | 'position' | 'school' | 'dob' | 'grade';

export interface RosterViewContext {
  rosterPlayers: Array<PlayerRecord & Record<string, any>>;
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
    activeTeamName,
    masterRosterStatusFilter,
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

  const addControlsEl = document.getElementById('masterRosterAddControls');
  if (addControlsEl) {
    addControlsEl.style.display = isPlayerRole ? 'none' : 'flex';
  }

  const posFilterEl = document.getElementById('masterRosterPosFilterSelect') as HTMLSelectElement | null;
  if (posFilterEl) posFilterEl.value = masterRosterPosFilter || 'ALL';
  const sortSelectEl = document.getElementById('masterRosterSortSelect') as HTMLSelectElement | null;
  if (sortSelectEl) sortSelectEl.value = masterRosterSortBy || 'name';
  const sortDirBtn = document.getElementById('masterRosterSortDirBtn');
  if (sortDirBtn) {
    sortDirBtn.innerHTML = masterRosterSortDir === 'desc' ? '&darr; Desc' : '&uarr; Asc';
  }

  const readinessByPlayer = rosterPlayers.map(getPlayerReviewReadiness);
  const reviewedCount = readinessByPlayer.filter(r => r.hasAnyReview).length;
  const needsReviewCount = rosterPlayers.length - reviewedCount;

  const countAllEl = document.getElementById('rosterFilterCountAll');
  const countNeedsReviewEl = document.getElementById('rosterFilterCountNeedsReview');
  const countReviewedEl = document.getElementById('rosterFilterCountReviewed');
  const reviewProgressChip = document.getElementById('masterRosterReviewProgressChip');
  if (countAllEl) countAllEl.textContent = String(rosterPlayers.length);
  if (countNeedsReviewEl) countNeedsReviewEl.textContent = String(needsReviewCount);
  if (countReviewedEl) countReviewedEl.textContent = String(reviewedCount);
  if (reviewProgressChip) {
    reviewProgressChip.textContent = reviewedCount + '/' + rosterPlayers.length + ' Reviewed';
    reviewProgressChip.className = 'badge ' + (rosterPlayers.length > 0 && reviewedCount === rosterPlayers.length ? 'badge-emerald' : 'badge-navy');
  }

  document.querySelectorAll('.roster-filter-pill').forEach(pill => {
    pill.classList.toggle('active', pill.getAttribute('data-roster-filter') === masterRosterStatusFilter);
  });

  const summaryEl = document.getElementById('rosterSummaryText');
  const masterSummaryEl = document.getElementById('masterRosterSummaryText');
  if (summaryEl) {
    summaryEl.textContent =
      presentCount + ' Present • ' + absentCount + ' Not Present (Not Present players auto-filtered out of Scrimmage Lineups)';
  }
  if (masterSummaryEl) {
    masterSummaryEl.textContent =
      rosterPlayers.length +
      ' Players on ' +
      activeTeamName +
      ' Roster • Click any player name to open their 360° Profile & IDP' +
      (!canDeleteMasterPlayers ? ' • Roster removal protected (Head Coach / Admin only)' : '');
  }

  if (grid) {
    grid.innerHTML = rosterPlayers
      .map((p, idx) => {
        const isPresent = (p.attendanceStatus || 'present') === 'present';
        const bg = isPresent ? '#f0fdf4' : '#fef2f2';
        const border = isPresent ? '#86efac' : '#fca5a5';
        return (
          '<div style="background:' + bg + ';border:1px solid ' + border + ';border-radius:11px;padding:9px 11px;display:flex;flex-direction:column;gap:6px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
              '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                '<span style="font-weight:800;font-size:0.84rem;color:#0A2647;" title="' + escapeHtml(p.name) + '">' + escapeHtml(formatPlayerShortName(p.name)) + '</span>' +
                (isTrainOnlyPlayer(p) ? '<span class="badge badge-amber" style="font-size:0.56rem;padding:1px 5px;">TRAIN ONLY</span>' : '') +
                (p.positions && p.positions.length ? '<span class="pos-pill">' + escapeHtml(p.positions.join('/')) + '</span>' : '') +
              '</div>' +
              '<div style="display:flex;align-items:center;gap:5px;">' +
                '<button type="button" class="att-toggle-btn session-att-present-btn' + (isPresent ? ' present-active' : '') + '" data-idx="' + idx + '" title="Present">&#10003;</button>' +
                '<button type="button" class="att-toggle-btn session-att-absent-btn' + (!isPresent ? ' absent-active' : '') + '" data-idx="' + idx + '" title="Not Present">&#10005;</button>' +
              '</div>' +
            '</div>' +
            (!isPresent
              ? '<input type="text" class="input session-absence-reason-input" data-idx="' + idx + '" value="' + escapeHtml(p.absenceReason || '') + '" placeholder="Absence reason (e.g. Injured, Sick, Family Trip)..." style="padding:5px 8px;font-size:0.75rem;background:#ffffff;" />'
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
      if (masterRosterStatusFilter === 'NEEDS_REVIEW' && readiness.hasAnyReview) return;
      if (masterRosterStatusFilter === 'REVIEWED' && !readiness.hasAnyReview) return;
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

    const sortHdrArrow = (key: MasterRosterSortKey) => {
      if (masterRosterSortBy !== key) return '';
      return masterRosterSortDir === 'desc' ? ' &darr;' : ' &uarr;';
    };

    const headerHtml =
      '<div class="roster-bar-header">' +
        '<div><button type="button" class="roster-sort-hdr-btn' + (masterRosterSortBy === 'jersey' ? ' active' : '') + '" data-sort-by="jersey">#Jersey' + sortHdrArrow('jersey') + '</button></div>' +
        '<div><button type="button" class="roster-sort-hdr-btn' + (masterRosterSortBy === 'name' ? ' active' : '') + '" data-sort-by="name">Player Name' + sortHdrArrow('name') + '</button></div>' +
        '<div><button type="button" class="roster-sort-hdr-btn' + (masterRosterSortBy === 'position' ? ' active' : '') + '" data-sort-by="position">Position' + sortHdrArrow('position') + '</button></div>' +
        '<div><button type="button" class="roster-sort-hdr-btn' + (masterRosterSortBy === 'school' ? ' active' : '') + '" data-sort-by="school">School' + sortHdrArrow('school') + '</button></div>' +
        '<div><button type="button" class="roster-sort-hdr-btn' + (masterRosterSortBy === 'dob' ? ' active' : '') + '" data-sort-by="dob">Date of Birth' + sortHdrArrow('dob') + '</button></div>' +
        '<div><button type="button" class="roster-sort-hdr-btn' + (masterRosterSortBy === 'grade' ? ' active' : '') + '" data-sort-by="grade">Grade' + sortHdrArrow('grade') + '</button></div>' +
        '<div style="text-align:right;">Reviews &amp; Actions</div>' +
      '</div>';

    const rowsHtml =
      filteredRows.length === 0
        ? '<div style="font-size:0.82rem;color:#64748b;text-align:center;padding:24px;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:12px;">No roster players match your current filter.</div>'
        : filteredRows
            .map(({ player, idx, readiness, colKey }) => {
              const footShort = player.preferredFoot
                ? player.preferredFoot === 'Two-Footed'
                  ? '2F'
                  : player.preferredFoot.charAt(0) + 'F'
                : '';
              const fitStatus = player.fitnessStatus || 'fit';
              const dobInfo = player.dob ? validateAndFormatDob(player.dob) : { valid: true, formatted: '' };
              const dobDisplay = dobInfo.valid && dobInfo.formatted ? dobInfo.formatted : player.dob || '—';
              const rawPositions = Array.isArray(player.positions) ? player.positions : [];
              const isTrainOnly = isTrainOnlyPlayer(player);
              const cleanPositions = rawPositions.filter(p => !isTrainOnlyPositionToken(p));
              const posLabel = cleanPositions.length ? cleanPositions.join('/') : (isTrainOnly ? '' : 'Unassigned');

              return (
                '<div class="roster-bar-row">' +
                  '<div class="roster-bar-cell roster-bar-cell-jersey">' +
                    '<button type="button" class="jersey-num-pill edit-roster-jersey-btn' + (player.jerseyNumber ? '' : ' unassigned') + '" data-idx="' + idx + '" title="Edit Jersey # &amp; Profile">' +
                      (player.jerseyNumber ? '#' + escapeHtml(player.jerseyNumber) : '+#') +
                    '</button>' +
                  '</div>' +
                  '<div class="roster-bar-cell roster-bar-cell-name">' +
                    '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                      '<button type="button" class="open-player-att-profile-btn roster-player-name-btn" data-idx="' + idx + '" title="' + escapeHtml(player.name) + ' — Open 360° Player Profile &amp; IDP" style="background:none;border:none;padding:0;text-align:left;cursor:pointer;font-family:inherit;font-weight:900;font-size:0.86rem;color:#0A2647;text-decoration:underline dotted #94a3b8;">' +
                        escapeHtml(formatPlayerShortName(player.name)) +
                      '</button>' +
                      (footShort
                        ? '<span style="font-size:0.62rem;font-weight:800;background:#e2e8f0;color:#334155;padding:1px 5px;border-radius:4px;" title="Preferred Foot: ' + escapeHtml(player.preferredFoot) + '">' + escapeHtml(footShort) + '</span>'
                        : '') +
                      (fitStatus !== 'fit'
                        ? '<span class="fitness-pill fitness-' + fitStatus + '" title="' + escapeHtml(player.fitnessNote || getFitnessStatusLabel(fitStatus)) + '">' + escapeHtml(getFitnessStatusLabel(fitStatus)) + '</span>'
                        : '') +
                    '</div>' +
                  '</div>' +
                  '<div class="roster-bar-cell roster-bar-cell-pos">' +
                    '<span class="roster-bar-meta-label">Pos:</span>' +
                    '<div class="roster-pos-inline">' +
                      (!isPlayerRole
                        ? '<select class="roster-col-select" data-idx="' + idx + '" style="font-size:0.7rem;font-weight:800;color:#0A2647;background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;padding:2px 5px;cursor:pointer;">' +
                            POSITION_COLUMNS.map(
                              c => '<option value="' + c.key + '"' + (colKey === c.key ? ' selected' : '') + '>' + c.label + '</option>'
                            ).join('') +
                            (colKey === 'UNASSIGNED' ? '<option value="UNASSIGNED" selected>Pos...</option>' : '') +
                          '</select>'
                        : '') +
                      (posLabel
                        ? '<button type="button" class="pos-pill edit-roster-player-btn" data-idx="' + idx + '" title="Edit Positions &amp; Profile" style="border:none;cursor:pointer;">' +
                            escapeHtml(posLabel) +
                          '</button>'
                        : '') +
                      (isTrainOnly
                        ? '<span class="badge badge-amber" style="font-size:0.58rem;padding:1px 6px;white-space:nowrap;">TRAIN ONLY</span>'
                        : '') +
                    '</div>' +
                  '</div>' +
                  '<div class="roster-bar-cell roster-bar-cell-school" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + escapeHtml(player.school || '') + '">' +
                    '<span class="roster-bar-meta-label">School:</span>' +
                    '<span style="font-weight:700;color:' + (player.school ? '#1e293b' : '#94a3b8') + ';">' + escapeHtml(player.school || '—') + '</span>' +
                  '</div>' +
                  '<div class="roster-bar-cell roster-bar-cell-dob" style="font-variant-numeric:tabular-nums;">' +
                    '<span class="roster-bar-meta-label">DOB:</span>' +
                    '<span style="font-weight:700;color:' + (player.dob ? '#1e293b' : '#94a3b8') + ';">' + escapeHtml(dobDisplay) + '</span>' +
                  '</div>' +
                  '<div class="roster-bar-cell roster-bar-cell-grade">' +
                    '<span class="roster-bar-meta-label">Grade:</span>' +
                    '<span style="font-weight:800;color:' + (player.grade ? '#0A2647' : '#94a3b8') + ';">' + escapeHtml(player.grade || '—') + '</span>' +
                  '</div>' +
                  '<div class="roster-bar-cell roster-bar-cell-actions" style="display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap;">' +
                    (readiness.belowStandardCount > 0
                      ? '<span class="rating-pill-chip rating-pill-below_standard" title="' + readiness.belowStandardCount + ' criterion rated Below Standard in latest review">' + readiness.belowStandardCount + ' Below</span>'
                      : '') +
                    '<button type="button" class="roster-review-pill ' + readiness.pillClass + ' open-player-review-badge-btn" data-idx="' + idx + '" title="Open 360° Evaluation Windows">' +
                      (readiness.completedCount > 0 ? '&#10003; ' : '&#9998; ') + escapeHtml(readiness.label) +
                    '</button>' +
                    (canDeleteMasterPlayers
                      ? '<button type="button" class="btn btn-danger btn-sm remove-roster-player-btn" data-idx="' + idx + '" title="Remove player from Master Roster" style="padding:2px 7px;">&times;</button>'
                      : '') +
                  '</div>' +
                '</div>'
              );
            })
            .join('');

    masterGrid.innerHTML = '<div class="roster-horizontal-table">' + headerHtml + rowsHtml + '</div>';

    masterGrid.querySelectorAll('.roster-sort-hdr-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const key = (btn.getAttribute('data-sort-by') || 'name') as MasterRosterSortKey;
        if (typeof onSortChange === 'function') onSortChange(key);
      };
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
      persistCurrentTeamState();
      renderRoster();
      renderSessionParts();
      renderGameRoster();
      renderGamePitch();
      showToast('Removed ' + removed.name + ' from Roster & Game Day squad');
    };
  });

  document.querySelectorAll('.roster-col-select').forEach(node => {
    const sel = node as HTMLSelectElement;
    sel.onchange = () => {
      const i = parseInt(sel.dataset.idx || '-1', 10);
      const newPos = sel.value;
      if (rosterPlayers[i] && newPos !== 'UNASSIGNED') {
        const rest = (rosterPlayers[i].positions || []).filter((p: string) => p.toUpperCase() !== newPos);
        rosterPlayers[i].positions = [newPos, ...rest];
        rosterPlayers[i].updatedAt = Date.now();
        syncMasterRosterToGameDay();
        persistCurrentTeamState();
        renderRoster();
        renderGameRoster();
        renderGamePitch();
      }
    };
  });

  document.querySelectorAll('.edit-roster-player-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const i = parseInt(btn.dataset.idx || '-1', 10);
      openPlayerAttendanceModal(i, 'profile', 'profileEditJerseyInput', 'roster');
    };
  });
}
