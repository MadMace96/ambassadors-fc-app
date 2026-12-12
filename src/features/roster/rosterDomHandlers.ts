import { EVAL_WINDOW_META } from '../../shared/constants.ts';
import {
  countEvaluationRatedFields,
  createBlankEvaluationWindow,
  escapeHtml,
  isTrainOnlyPlayer,
  normalizePlayerAttendanceModel,
  parseBulkRosterEntries,
  parseSingleRosterEntry,
  resolveRubricRoleFromPositions,
  validateAndFormatDob
} from '../../shared/utils/index.ts';

export interface RosterDomContext {
  getActiveTeamName: () => string;
  getRosterPlayers: () => any[];
  setRosterPlayers: (list: any[]) => void;
  getDeletedPlayerIds: () => Record<string, number>;
  getIsSessionReadOnlyView: () => boolean;
  setMasterRosterStatusFilter: (filter: string) => void;
  setMasterRosterPosFilter: (pos: string) => void;
  getMasterRosterSortBy: () => string;
  setMasterRosterSortBy: (sortBy: 'name' | 'jersey' | 'position' | 'school' | 'dob' | 'grade') => void;
  getMasterRosterSortDir: () => 'asc' | 'desc';
  setMasterRosterSortDir: (dir: 'asc' | 'desc') => void;
  getPlayerProfileReturnTab: () => string;
  switchTab: (tabKey: string) => void;
  canManageMasterRosterDeletes: () => boolean;
  syncMasterRosterToGameDay: (opts?: any) => void;
  syncLiveSessionAttendanceSnapshot: () => void;
  markSessionDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: any) => void;
  renderRoster: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  showToast: (msg: string) => void;
}

export function initRosterDomHandlers(ctx: RosterDomContext): {
  closePlayerAttProfile: () => void;
} {
  const playerAttModal = document.getElementById('playerAttendanceModal');
  const closePlayerAttBtn = document.getElementById('closePlayerAttModalBtn');
  const donePlayerAttBtn = document.getElementById('donePlayerAttModalBtn');
  const closePlayerAttProfile = () => {
    if (playerAttModal) {
      playerAttModal.classList.remove('open', 'active');
    }
    const targetTab = ctx.getPlayerProfileReturnTab() || 'roster';
    ctx.switchTab(targetTab);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };
  if (closePlayerAttBtn) closePlayerAttBtn.onclick = closePlayerAttProfile;
  if (donePlayerAttBtn) donePlayerAttBtn.onclick = closePlayerAttProfile;

  const masterRosterSearch = document.getElementById('masterRosterSearchInput');
  if (masterRosterSearch) {
    (masterRosterSearch as HTMLInputElement).oninput = ctx.renderRoster;
  }
  document.querySelectorAll('.roster-filter-pill').forEach(pill => {
    (pill as HTMLElement).onclick = function() {
      ctx.setMasterRosterStatusFilter((this as HTMLElement).getAttribute('data-roster-filter') || 'ALL');
      ctx.renderRoster();
    };
  });

  const posFilterSelect = document.getElementById('masterRosterPosFilterSelect') as HTMLSelectElement | null;
  if (posFilterSelect) {
    posFilterSelect.onchange = () => {
      ctx.setMasterRosterPosFilter(posFilterSelect.value || 'ALL');
      ctx.renderRoster();
    };
  }
  const sortSelect = document.getElementById('masterRosterSortSelect') as HTMLSelectElement | null;
  if (sortSelect) {
    sortSelect.onchange = () => {
      ctx.setMasterRosterSortBy((sortSelect.value as any) || 'name');
      ctx.renderRoster();
    };
  }
  const sortDirBtn = document.getElementById('masterRosterSortDirBtn');
  if (sortDirBtn) {
    sortDirBtn.onclick = () => {
      ctx.setMasterRosterSortDir(ctx.getMasterRosterSortDir() === 'asc' ? 'desc' : 'asc');
      ctx.renderRoster();
    };
  }

  const addPlayerBtn = document.getElementById('addPlayerBtn');
  const newPlayerInput = document.getElementById('newPlayerNameInput') as HTMLInputElement | null;
  if (addPlayerBtn && newPlayerInput) {
    const handleAddSessionPlayer = () => {
      const parsed = parseSingleRosterEntry(newPlayerInput.value);
      if (!parsed) return;
      ctx.getRosterPlayers().push(parsed);
      ctx.syncMasterRosterToGameDay();
      newPlayerInput.value = '';
      ctx.syncLiveSessionAttendanceSnapshot();
      if (!ctx.getIsSessionReadOnlyView()) ctx.markSessionDirty(true);
      ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderRoster();
      ctx.renderSessionParts();
      ctx.renderGameRoster();
      ctx.renderGamePitch();
    };
    addPlayerBtn.onclick = handleAddSessionPlayer;
    newPlayerInput.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddSessionPlayer(); } };
  }

  const markAllBtn = document.getElementById('markAllPresentBtn');
  if (markAllBtn) {
    markAllBtn.onclick = () => {
      ctx.getRosterPlayers().forEach(p => {
        p.present = true;
        p.attendanceStatus = 'present';
        p.absenceReason = ''; p.updatedAt = Date.now();
      });
      ctx.syncLiveSessionAttendanceSnapshot();
      if (!ctx.getIsSessionReadOnlyView()) ctx.markSessionDirty(true);
      ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderRoster();
      ctx.renderSessionParts();
    };
  }

  const masterAddBtn = document.getElementById('masterAddPlayerBtn');
  const masterInput = document.getElementById('masterNewPlayerNameInput') as HTMLInputElement | null;
  if (masterAddBtn && masterInput) {
    const handleMasterAdd = () => {
      const parsed = parseSingleRosterEntry(masterInput.value);
      if (!parsed) return;
      ctx.getRosterPlayers().push(parsed);
      ctx.syncMasterRosterToGameDay();
      masterInput.value = '';
      const addSheet = document.getElementById('stickyAddPlayerSheet');
      if (addSheet) { addSheet.classList.remove('open'); addSheet.setAttribute('aria-hidden', 'true'); }
      document.getElementById('stickyOpenAddPlayerBtn')?.setAttribute('aria-expanded', 'false');
      ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderRoster(); ctx.renderSessionParts(); ctx.renderGameRoster(); ctx.renderGamePitch();
      ctx.showToast('Added ' + parsed.name + ' to ' + ctx.getActiveTeamName() + ' roster & Game Day squad!');
    };
    masterAddBtn.onclick = handleMasterAdd;
    masterInput.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); handleMasterAdd(); } };
  }

  const toggleBulkDrawerBtn = document.getElementById('toggleBulkRosterPasteBtn');
  const bulkDrawer = document.getElementById('bulkRosterPasteDrawer');
  const bulkTextarea = document.getElementById('bulkRosterPasteTextarea') as HTMLTextAreaElement | null;
  const bulkAppendBtn = document.getElementById('bulkAppendRosterBtn');
  const bulkReplaceBtn = document.getElementById('bulkReplaceRosterBtn');
  const bulkClearBtn = document.getElementById('bulkClearTextareaBtn');

  const bulkPreviewBox = document.getElementById('bulkRosterPreviewBox');

  const parseBulkRosterLines = (rawText: string) => {
    return parseBulkRosterEntries(rawText);
  };

  const renderBulkPastePreview = () => {
    if (!bulkPreviewBox || !bulkTextarea) return;
    const raw = bulkTextarea.value || '';
    if (!raw.trim()) {
      bulkPreviewBox.style.display = 'none';
      bulkPreviewBox.innerHTML = '';
      return;
    }
    const parsed = parseBulkRosterLines(raw);
    if (parsed.length === 0) {
      bulkPreviewBox.style.display = 'block';
      bulkPreviewBox.innerHTML =
        '<div class="bulk-preview-empty">No valid player rows detected yet. Paste tab-separated columns or <code>First Last - Pos</code> lines.</div>';
      return;
    }
    const trainOnlyCount = parsed.filter(p => isTrainOnlyPlayer(p)).length;
    const rowsHtml = parsed
      .map(p => {
        const dobInfo = p.dob ? validateAndFormatDob(p.dob) : { valid: true, formatted: '' };
        const dobDisp = dobInfo.valid && dobInfo.formatted ? dobInfo.formatted : p.dob || '—';
        const posDisp = Array.isArray(p.positions) && p.positions.length ? p.positions.join('/') : '—';
        const flagParts: string[] = [];
        if (isTrainOnlyPlayer(p)) flagParts.push('<span class="badge badge-amber" style="font-size:0.56rem;padding:1px 5px;">TRAIN ONLY</span>');
        if (p.fitnessNote && !isTrainOnlyPlayer(p)) flagParts.push('<span class="bulk-preview-note">' + escapeHtml(p.fitnessNote) + '</span>');
        return (
          '<tr>' +
            '<td class="bulk-prev-jersey">' + (p.jerseyNumber ? '#' + escapeHtml(p.jerseyNumber) : '—') + '</td>' +
            '<td class="bulk-prev-name">' + escapeHtml(p.name) + '</td>' +
            '<td>' + (posDisp !== '—' ? '<span class="pos-pill">' + escapeHtml(posDisp) + '</span>' : '<span class="bulk-prev-muted">—</span>') + '</td>' +
            '<td>' + (p.school ? escapeHtml(p.school) : '<span class="bulk-prev-muted">—</span>') + '</td>' +
            '<td class="bulk-prev-dob">' + (dobDisp !== '—' ? escapeHtml(dobDisp) : '<span class="bulk-prev-muted">—</span>') + '</td>' +
            '<td>' + (p.grade ? escapeHtml(p.grade) : '<span class="bulk-prev-muted">—</span>') + '</td>' +
            '<td>' + (flagParts.length ? flagParts.join(' ') : '<span class="bulk-prev-muted">—</span>') + '</td>' +
          '</tr>'
        );
      })
      .join('');

    bulkPreviewBox.style.display = 'block';
    bulkPreviewBox.innerHTML =
      '<div class="bulk-preview-hdr">' +
        '<span>Detected <strong>' + parsed.length + '</strong> Player' + (parsed.length === 1 ? '' : 's') + '</span>' +
        '<div style="display:flex;gap:6px;align-items:center;">' +
          (trainOnlyCount > 0 ? '<span class="badge badge-amber">' + trainOnlyCount + ' Train Only</span>' : '') +
          '<span class="badge badge-emerald">Ready to Import</span>' +
        '</div>' +
      '</div>' +
      '<div class="bulk-preview-table-wrap">' +
        '<table class="bulk-preview-table">' +
          '<thead><tr><th>#</th><th>Player Name</th><th>Pos</th><th>School</th><th>DOB</th><th>Grade</th><th>Notes</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table>' +
      '</div>';
  };

  if (toggleBulkDrawerBtn && bulkDrawer) {
    toggleBulkDrawerBtn.onclick = () => {
      const isOpen = bulkDrawer.style.display === 'block';
      bulkDrawer.style.display = isOpen ? 'none' : 'block';
      if (!isOpen && bulkTextarea) {
        bulkTextarea.focus();
        renderBulkPastePreview();
      }
    };
  }
  if (bulkTextarea) {
    bulkTextarea.addEventListener('input', renderBulkPastePreview);
    bulkTextarea.addEventListener('paste', () => {
      setTimeout(renderBulkPastePreview, 0);
    });
  }
  if (bulkClearBtn && bulkTextarea) {
    bulkClearBtn.onclick = () => {
      bulkTextarea.value = '';
      renderBulkPastePreview();
      bulkTextarea.focus();
    };
  }
  const normRosterNameKey = (nameStr: string) => String(nameStr || '').trim().replace(/\s+/g, ' ').toLowerCase();

  const mergeIncomingPlayerIntoExisting = (existing: any, incoming: any) => {
    if (!existing || !incoming) return;
    normalizePlayerAttendanceModel(existing);
    if (incoming.jerseyNumber) {
      existing.jerseyNumber = String(incoming.jerseyNumber).replace(/^#/, '').trim();
    }
    if (incoming.school) {
      existing.school = String(incoming.school).trim();
    }
    if (incoming.dob) {
      existing.dob = String(incoming.dob).trim();
    }
    if (incoming.grade) {
      existing.grade = String(incoming.grade).trim();
    }
    if (incoming.preferredFoot) {
      existing.preferredFoot = String(incoming.preferredFoot).trim();
    }
    if (incoming.trainOnly) {
      existing.trainOnly = true;
    }
    if (incoming.fitnessNote && !existing.fitnessNote) {
      existing.fitnessNote = String(incoming.fitnessNote).trim();
    }
    const staleFieldTokens = new Set(
      [incoming.school, incoming.dob, incoming.grade]
        .filter(Boolean)
        .map(v => String(v).trim().toUpperCase())
    );
    const cleanedExistingPos = (Array.isArray(existing.positions) ? existing.positions : []).filter(
      (pos: string) => !staleFieldTokens.has(String(pos || '').trim().toUpperCase())
    );
    if (Array.isArray(incoming.positions) && incoming.positions.length > 0) {
      existing.positions = Array.from(new Set([...cleanedExistingPos, ...incoming.positions]));
    } else if (staleFieldTokens.size > 0) {
      existing.positions = cleanedExistingPos;
    }
    existing.rubricRole = resolveRubricRoleFromPositions(existing.positions);
    if (existing.evaluations && typeof existing.evaluations === 'object') {
      EVAL_WINDOW_META.forEach(w => {
        const winDoc = existing.evaluations[w.id];
        if (winDoc && countEvaluationRatedFields(winDoc) === 0) {
          existing.evaluations[w.id] = createBlankEvaluationWindow(w.id, existing.rubricRole, {
            seasonYear: winDoc.seasonYear,
            status: winDoc.status
          });
        }
      });
    }
    normalizePlayerAttendanceModel(existing); existing.updatedAt = Date.now();
  };

  const commitRosterBulkSync = (toastMsg: string) => {
    ctx.syncMasterRosterToGameDay();
    ctx.persistCurrentTeamState({ immediate: true });
    ctx.renderRoster();
    ctx.renderSessionParts();
    ctx.renderGameRoster();
    ctx.renderGamePitch();
    if (toastMsg) ctx.showToast(toastMsg);
  };

  const openBulkRosterMergeModal = (duplicates: any[], newPlayers: any[]) => {
    const modal = document.getElementById('bulkRosterMergeModal');
    const badgesEl = document.getElementById('bulkMergeSummaryBadges');
    const listEl = document.getElementById('bulkMergeDupesList');
    const footerStatusEl = document.getElementById('bulkMergeFooterStatus');
    const mergeAllBtn = document.getElementById('bulkMergeAllBtn');
    const skipAllBtn = document.getElementById('bulkSkipAllDupesBtn');
    const finishBtn = document.getElementById('finishBulkMergeModalBtn');
    const closeBtn = document.getElementById('closeBulkMergeModalBtn');
    const cancelBtn = document.getElementById('cancelBulkMergeModalBtn');
    if (!modal || !listEl) return;

    let newAddedCommitted = false;
    const rows = duplicates.map(d => ({
      existing: d.existing,
      incoming: d.incoming,
      status: 'pending' as 'pending' | 'merged' | 'skipped' | 'separate'
    }));

    const finalizeImportAndClose = (autoFromRowResolve: boolean) => {
      let mergedCount = 0;
      let addedSepCount = 0;
      let skippedCount = 0;
      rows.forEach(r => {
        if (r.status === 'merged') mergedCount++;
        else if (r.status === 'separate') addedSepCount++;
        else skippedCount++;
      });
      let newCount = 0;
      if (!newAddedCommitted && newPlayers.length > 0) {
        ctx.getRosterPlayers().push(...newPlayers);
        newAddedCommitted = true;
        newCount = newPlayers.length;
      }
      if (bulkTextarea) bulkTextarea.value = '';
      renderBulkPastePreview();
      modal.classList.remove('open');
      const parts: string[] = [];
      if (mergedCount > 0) parts.push(mergedCount + ' merged');
      if (newCount + addedSepCount > 0) parts.push((newCount + addedSepCount) + ' added');
      if (skippedCount > 0) parts.push(skippedCount + ' skipped');
      commitRosterBulkSync(parts.length ? ('Bulk import complete: ' + parts.join(', ') + '!') : (autoFromRowResolve ? 'Bulk import complete!' : ''));
    };

    const renderMergeModal = () => {
      const pendingCount = rows.filter(r => r.status === 'pending').length;
      const mergedCount = rows.filter(r => r.status === 'merged').length;
      if (badgesEl) {
        badgesEl.innerHTML =
          '<span class="badge badge-amber">' + pendingCount + ' Pending Duplicate' + (pendingCount === 1 ? '' : 's') + '</span>' +
          (mergedCount > 0 ? '<span class="badge badge-emerald">&#10003; ' + mergedCount + ' Merged</span>' : '') +
          '<span class="badge badge-navy">' + newPlayers.length + ' New Player' + (newPlayers.length === 1 ? '' : 's') + '</span>';
      }
      if (footerStatusEl) {
        footerStatusEl.textContent = pendingCount > 0
          ? (pendingCount + ' duplicate' + (pendingCount === 1 ? '' : 's') + ' left to decide' + (newPlayers.length > 0 ? (' • ' + newPlayers.length + ' new player(s) ready') : ''))
          : 'All duplicates handled!';
      }
      if (finishBtn) {
        finishBtn.textContent = newPlayers.length > 0 && !newAddedCommitted
          ? ('Finish & Add ' + newPlayers.length + ' New Player' + (newPlayers.length === 1 ? '' : 's'))
          : 'Done';
      }
      if (mergeAllBtn) {
        mergeAllBtn.style.display = pendingCount > 0 ? 'inline-flex' : 'none';
      }
      if (skipAllBtn) {
        skipAllBtn.style.display = pendingCount > 0 ? 'inline-flex' : 'none';
      }

      listEl.innerHTML = rows.map((r, idx) => {
        const ex = r.existing;
        const inc = r.incoming;
        const fmtSummary = (p: any, posOverride?: string[], jerseyOverride?: string) => {
          const jVal = jerseyOverride !== undefined ? jerseyOverride : p.jerseyNumber;
          const posVal = posOverride !== undefined ? posOverride : p.positions;
          const parts = [
            jVal ? '#' + jVal : 'No #',
            posVal && posVal.length ? posVal.join('/') : 'Unassigned'
          ];
          if (p.school) parts.push(p.school);
          if (p.dob) parts.push(p.dob);
          if (p.grade) parts.push('Gr ' + p.grade);
          if (isTrainOnlyPlayer(p)) parts.push('Train Only');
          return parts.join(' • ');
        };
        const exSummary = fmtSummary(ex);
        const incSummary = fmtSummary(inc);
        const mergedJersey = inc.jerseyNumber || ex.jerseyNumber;
        const staleTokens = new Set([inc.school, inc.dob, inc.grade].filter(Boolean).map((v: string) => String(v).trim().toUpperCase()));
        const cleanExPos = (Array.isArray(ex.positions) ? ex.positions : []).filter((p: string) => !staleTokens.has(String(p || '').trim().toUpperCase()));
        const mergedPositions = Array.from(new Set([...cleanExPos, ...(Array.isArray(inc.positions) ? inc.positions : [])]));
        const afterPreview = {
          school: inc.school || ex.school,
          dob: inc.dob || ex.dob,
          grade: inc.grade || ex.grade,
          trainOnly: Boolean(ex.trainOnly || inc.trainOnly)
        };
        const afterSummary = fmtSummary(afterPreview, mergedPositions, mergedJersey);

        let actionsHtml = '';
        if (r.status === 'pending') {
          actionsHtml =
            '<div style="display:flex;flex-wrap:wrap;gap:5px;">' +
              '<button type="button" class="btn btn-emerald btn-sm bulk-merge-one-btn" data-ridx="' + idx + '">&#10003; Merge</button>' +
              '<button type="button" class="btn btn-outline btn-sm bulk-skip-one-btn" data-ridx="' + idx + '">Skip</button>' +
              '<button type="button" class="btn btn-outline btn-sm bulk-add-sep-one-btn" data-ridx="' + idx + '" title="Add as a separate duplicate entry">+ Add Separate</button>' +
            '</div>';
        } else if (r.status === 'merged') {
          actionsHtml = '<span class="badge badge-emerald">&#10003; Merged</span>';
        } else if (r.status === 'separate') {
          actionsHtml = '<span class="badge badge-navy">+ Added Separate</span>';
        } else {
          actionsHtml = '<span class="badge badge-amber">Skipped</span>';
        }

        return '<div style="background:' + (r.status === 'merged' ? '#ecfdf5' : '#ffffff') + ';border:1px solid ' + (r.status === 'merged' ? '#86efac' : '#cbd5e1') + ';border-radius:10px;padding:10px 12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">' +
          '<div style="flex:1;min-width:220px;">' +
            '<div style="font-size:0.88rem;font-weight:900;color:#0A2647;">' + escapeHtml(ex.name) + '</div>' +
            '<div style="font-size:0.73rem;color:#64748b;margin-top:2px;">' +
              '<span><strong>Current:</strong> ' + escapeHtml(exSummary) + '</span> &rarr; ' +
              '<span style="color:#1e4e8c;"><strong>Pasted:</strong> ' + escapeHtml(incSummary) + '</span>' +
            '</div>' +
            (r.status === 'pending'
              ? '<div style="font-size:0.71rem;color:#065f46;font-weight:700;margin-top:2px;">If merged: ' + escapeHtml(afterSummary) + '</div>'
              : '') +
          '</div>' +
          actionsHtml +
        '</div>';
      }).join('');

      listEl.querySelectorAll('.bulk-merge-one-btn').forEach(btn => {
        (btn as HTMLElement).onclick = () => {
          const r = rows[parseInt(btn.getAttribute('data-ridx') || '0', 10)];
          if (!r || r.status !== 'pending') return;
          mergeIncomingPlayerIntoExisting(r.existing, r.incoming);
          r.status = 'merged';
          commitRosterBulkSync('Merged updates into ' + r.existing.name + '!');
          if (rows.every(x => x.status !== 'pending')) finalizeImportAndClose(true);
          else renderMergeModal();
        };
      });
      listEl.querySelectorAll('.bulk-skip-one-btn').forEach(btn => {
        (btn as HTMLElement).onclick = () => {
          const r = rows[parseInt(btn.getAttribute('data-ridx') || '0', 10)];
          if (!r || r.status !== 'pending') return;
          r.status = 'skipped';
          if (rows.every(x => x.status !== 'pending')) finalizeImportAndClose(true);
          else renderMergeModal();
        };
      });
      listEl.querySelectorAll('.bulk-add-sep-one-btn').forEach(btn => {
        (btn as HTMLElement).onclick = () => {
          const r = rows[parseInt(btn.getAttribute('data-ridx') || '0', 10)];
          if (!r || r.status !== 'pending') return;
          ctx.getRosterPlayers().push(r.incoming);
          r.status = 'separate';
          commitRosterBulkSync('Added ' + r.incoming.name + ' as a separate player!');
          if (rows.every(x => x.status !== 'pending')) finalizeImportAndClose(true);
          else renderMergeModal();
        };
      });
    };

    if (mergeAllBtn) {
      mergeAllBtn.onclick = () => {
        rows.forEach(r => {
          if (r.status === 'pending') {
            mergeIncomingPlayerIntoExisting(r.existing, r.incoming);
            r.status = 'merged';
          }
        });
        finalizeImportAndClose(false);
      };
    }
    if (skipAllBtn) {
      skipAllBtn.onclick = () => {
        rows.forEach(r => {
          if (r.status === 'pending') r.status = 'skipped';
        });
        finalizeImportAndClose(false);
      };
    }
    if (finishBtn) finishBtn.onclick = () => finalizeImportAndClose(false);
    const closeAndKeepChanges = () => {
      modal.classList.remove('open');
    };
    if (closeBtn) closeBtn.onclick = closeAndKeepChanges;
    if (cancelBtn) cancelBtn.onclick = closeAndKeepChanges;

    renderMergeModal();
    modal.classList.add('open');
  };

  if (bulkAppendBtn && bulkTextarea) {
    bulkAppendBtn.onclick = () => {
      const parsedList = parseBulkRosterLines(bulkTextarea.value);
      if (!parsedList.length) return ctx.showToast('Paste at least one player name & position first.');

      const existingByName = new Map<string, any>();
      ctx.getRosterPlayers().forEach(p => {
        const k = normRosterNameKey(p && p.name);
        if (k && !existingByName.has(k)) existingByName.set(k, p);
      });

      const duplicates: any[] = [];
      const newPlayers: any[] = [];
      const seenNewByName = new Map<string, any>();

      parsedList.forEach(incoming => {
        const k = normRosterNameKey(incoming && incoming.name);
        if (!k) return;
        if (existingByName.has(k)) {
          duplicates.push({ existing: existingByName.get(k), incoming });
        } else if (seenNewByName.has(k)) {
          mergeIncomingPlayerIntoExisting(seenNewByName.get(k), incoming);
        } else {
          seenNewByName.set(k, incoming);
          newPlayers.push(incoming);
        }
      });

      if (duplicates.length === 0) {
        ctx.getRosterPlayers().push(...newPlayers);
        bulkTextarea.value = '';
        renderBulkPastePreview();
        commitRosterBulkSync('Added ' + newPlayers.length + ' player' + (newPlayers.length === 1 ? '' : 's') + ' to ' + ctx.getActiveTeamName() + ' & Game Day squad!');
      } else {
        openBulkRosterMergeModal(duplicates, newPlayers);
      }
    };
  }

  if (bulkReplaceBtn && bulkTextarea) {
    bulkReplaceBtn.onclick = () => {
      if (!ctx.canManageMasterRosterDeletes()) {
        return ctx.showToast('Only Head Coaches and Club Admins can replace the entire Master Roster.');
      }
      const parsedList = parseBulkRosterLines(bulkTextarea.value);
      if (!parsedList.length) return ctx.showToast('Paste at least one player name & position first.');
      const nextNameSet = new Set(parsedList.map(p => String(p.name || '').trim().toLowerCase()));
      const delTs = Date.now();
      const removedNames: string[] = [];
      const deletedIds = ctx.getDeletedPlayerIds();
      ctx.getRosterPlayers().forEach(p => {
        const pNameLow = String((p && p.name) || '').trim().toLowerCase();
        if (p && !nextNameSet.has(pNameLow)) {
          removedNames.push(p.name);
          if (p.id) deletedIds[String(p.id)] = delTs;
          if (pNameLow) deletedIds['name:' + pNameLow] = delTs;
        }
      });
      ctx.setRosterPlayers(parsedList);
      ctx.syncMasterRosterToGameDay({ removedNames });
      bulkTextarea.value = '';
      renderBulkPastePreview();
      ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderRoster();
      ctx.renderSessionParts();
      ctx.renderGameRoster();
      ctx.renderGamePitch();
      ctx.showToast('Replaced roster & synced ' + parsedList.length + ' players to Game Day!');
    };
  }

  return {
    closePlayerAttProfile
  };
}
