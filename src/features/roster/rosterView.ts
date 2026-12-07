import { POSITION_COLUMNS } from '../../shared/constants.ts';
import type { PlayerRecord } from '../../shared/contracts.ts';
import {
  getFitnessStatusLabel,
  getPlayerReviewReadiness,
  mapPositionToColumnKey,
  normalizePlayerAttendanceModel
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';

export interface RosterViewContext {
  rosterPlayers: Array<PlayerRecord & Record<string, any>>;
  activeTeamName: string;
  masterRosterStatusFilter: string;
  isSessionReadOnlyView: boolean;
  deletedPlayerIds: Record<string, number>;
  canManageMasterRosterDeletes: () => boolean;
  syncLiveSessionAttendanceSnapshot: () => void;
  markSessionDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: Record<string, unknown>) => void | Promise<void>;
  renderRoster: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  syncMasterRosterToGameDay: (opts?: { removedNames?: string[] }) => void;
  openPlayerAttendanceModal: (playerIdx: number, tab?: string, focusId?: string) => void;
  showToast: (msg: string) => void;
}

export function renderRosterView(ctx: RosterViewContext): void {
  const {
    rosterPlayers,
    activeTeamName,
    masterRosterStatusFilter,
    isSessionReadOnlyView,
    deletedPlayerIds,
    canManageMasterRosterDeletes,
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
  const canDeleteMasterPlayers = canManageMasterRosterDeletes();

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
      ' Roster • Click a player name for 360° Profile or a review badge to score rubric windows' +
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
                (p.trainOnly ? '<span class="badge badge-amber" style="font-size:0.56rem;padding:1px 5px;">TRAIN ONLY</span>' : '') +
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
    masterGrid.style.display = 'grid';
    masterGrid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(195px, 1fr))';
    masterGrid.style.gap = '12px';

    const searchInp = document.getElementById('masterRosterSearchInput') as HTMLInputElement | null;
    const query = (searchInp ? searchInp.value : '').trim().toLowerCase();

    const buckets: Record<string, Array<{ player: PlayerRecord & Record<string, any>; idx: number; readiness: ReturnType<typeof getPlayerReviewReadiness> }>> = {
      GK: [],
      CB: [],
      WB: [],
      CM: [],
      AM: [],
      ST: [],
      UNASSIGNED: []
    };
    rosterPlayers.forEach((p, idx) => {
      const readiness = readinessByPlayer[idx];
      if (masterRosterStatusFilter === 'NEEDS_REVIEW' && readiness.hasAnyReview) return;
      if (masterRosterStatusFilter === 'REVIEWED' && !readiness.hasAnyReview) return;
      if (query) {
        const hay = [
          p.name,
          p.jerseyNumber ? '#' + p.jerseyNumber : '',
          p.preferredFoot || '',
          getFitnessStatusLabel(p.fitnessStatus || 'fit'),
          readiness.label,
          p.trainOnly ? 'train only' : '',
          ...(Array.isArray(p.positions) ? p.positions : [])
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(query)) return;
      }
      const colKey = mapPositionToColumnKey(p.positions);
      buckets[colKey].push({ player: p, idx, readiness });
    });

    const colsToRender = POSITION_COLUMNS.slice();
    if (buckets.UNASSIGNED.length > 0) colsToRender.push({ key: 'UNASSIGNED', label: 'Unassigned' });

    masterGrid.innerHTML = colsToRender
      .map(col => {
        const items = buckets[col.key] || [];
        return (
          '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #0A2647;padding-bottom:6px;">' +
              '<span style="font-size:0.86rem;font-weight:900;color:#0A2647;">' + escapeHtml(col.label) + '</span>' +
              '<span class="badge badge-navy">' + items.length + '</span>' +
            '</div>' +
            (items.length === 0
              ? '<div style="font-size:0.74rem;color:#94a3b8;text-align:center;padding:12px 4px;">No players</div>'
              : items
                  .map(({ player, idx, readiness }) => {
                    const footShort = player.preferredFoot
                      ? player.preferredFoot === 'Two-Footed'
                        ? '2F'
                        : player.preferredFoot.charAt(0) + 'F'
                      : '';
                    const fitStatus = player.fitnessStatus || 'fit';

                    return (
                      '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:9px;padding:8px 9px;display:flex;flex-direction:column;gap:6px;">' +
                        '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">' +
                          '<div style="display:flex;align-items:center;gap:5px;min-width:0;flex:1;">' +
                            '<button type="button" class="jersey-num-pill edit-roster-jersey-btn' + (player.jerseyNumber ? '' : ' unassigned') + '" data-idx="' + idx + '" title="Edit Jersey # &amp; Profile">' +
                              (player.jerseyNumber ? '#' + escapeHtml(player.jerseyNumber) : '+#') +
                            '</button>' +
                            '<button type="button" class="open-player-att-profile-btn" data-idx="' + idx + '" title="' + escapeHtml(player.name) + ' — Open 360° Player Profile &amp; IDP" style="background:none;border:none;padding:0;text-align:left;cursor:pointer;font-family:inherit;font-weight:800;font-size:0.81rem;color:#0A2647;text-decoration:underline dotted #94a3b8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
                              escapeHtml(formatPlayerShortName(player.name)) +
                            '</button>' +
                          '</div>' +
                          (canDeleteMasterPlayers
                            ? '<button type="button" class="btn btn-danger btn-sm remove-roster-player-btn" data-idx="' + idx + '" title="Remove player from Master Roster" style="padding:1px 6px;">&times;</button>'
                            : '') +
                        '</div>' +
                        '<div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">' +
                          (player.trainOnly
                            ? '<span class="badge badge-amber" style="font-size:0.58rem;padding:1px 6px;" title="Excluded from Game Day lineups unless overridden per match">TRAIN ONLY</span>'
                            : '') +
                          (fitStatus !== 'fit'
                            ? '<span class="fitness-pill fitness-' + fitStatus + '" title="' + escapeHtml(player.fitnessNote || getFitnessStatusLabel(fitStatus)) + '">' + escapeHtml(getFitnessStatusLabel(fitStatus)) + '</span>'
                            : '') +
                          (footShort
                            ? '<span style="font-size:0.62rem;font-weight:800;background:#e2e8f0;color:#334155;padding:1px 5px;border-radius:4px;" title="Preferred Foot: ' + escapeHtml(player.preferredFoot) + '">' + escapeHtml(footShort) + '</span>'
                            : '') +
                          (readiness.belowStandardCount > 0
                            ? '<span class="rating-pill-chip rating-pill-below_standard" title="' + readiness.belowStandardCount + ' criterion rated Below Standard in latest review">' + readiness.belowStandardCount + ' Below Std</span>'
                            : '') +
                        '</div>' +
                        '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;flex-wrap:wrap;">' +
                          '<button type="button" class="roster-review-pill ' + readiness.pillClass + ' open-player-review-badge-btn" data-idx="' + idx + '" title="Open 360° Evaluation Windows">' +
                            (readiness.completedCount > 0 ? '&#10003; ' : '&#9998; ') + escapeHtml(readiness.label) +
                          '</button>' +
                          '<div style="display:flex;align-items:center;gap:4px;">' +
                            '<select class="roster-col-select" data-idx="' + idx + '" style="font-size:0.66rem;font-weight:800;color:#0A2647;background:#eff6ff;border:1px solid #bfdbfe;border-radius:5px;padding:1px 4px;cursor:pointer;">' +
                              POSITION_COLUMNS.map(
                                c => '<option value="' + c.key + '"' + (col.key === c.key ? ' selected' : '') + '>' + c.label + '</option>'
                              ).join('') +
                              (col.key === 'UNASSIGNED' ? '<option value="UNASSIGNED" selected>Pos...</option>' : '') +
                            '</select>' +
                            '<button type="button" class="pos-pill edit-roster-player-btn" data-idx="' + idx + '" title="Edit #Jersey, Positions &amp; Profile" style="border:none;cursor:pointer;">' +
                              escapeHtml(player.positions && player.positions.length ? player.positions.join('/') : 'Edit Profile') +
                            '</button>' +
                          '</div>' +
                        '</div>' +
                      '</div>'
                    );
                  })
                  .join('')) +
          '</div>'
        );
      })
      .join('');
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
    btn.onclick = () => openPlayerAttendanceModal(parseInt(btn.dataset.idx || '-1', 10), 'profile');
  });

  document.querySelectorAll('.open-player-att-badge-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => openPlayerAttendanceModal(parseInt(btn.dataset.idx || '-1', 10), 'attendance');
  });

  document.querySelectorAll('.open-player-review-badge-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => openPlayerAttendanceModal(parseInt(btn.dataset.idx || '-1', 10), 'reviews');
  });

  document.querySelectorAll('.edit-roster-jersey-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => openPlayerAttendanceModal(parseInt(btn.dataset.idx || '-1', 10), 'profile', 'profileEditJerseyInput');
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
      openPlayerAttendanceModal(i, 'profile', 'profileEditJerseyInput');
    };
  });
}
