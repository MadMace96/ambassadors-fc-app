import { CLUB_ADMIN_EMAIL } from '../../shared/constants.ts';
import { escapeHtml, getLocalTodayIso, normalizePlayerAttendanceModel } from '../../shared/utils/index.ts';
import { computeDefaultSeasonCode } from './clubGovernanceState.ts';

export interface SeasonAndCallUpContext {
  getIsClubAdmin: () => boolean;
  getCurrentUser: () => any;
  getActiveTeamName: () => string;
  getClubTeamsRegistry: () => any[];
  getSeasonsRegistry: () => any;
  getArchivedSeasonSnapshots: () => Record<string, any>;
  getPermanentPlayersRegistry: () => Record<string, any>;
  getRosterPlayers: () => any[];
  getGameRosterPlayers: () => any[];
  getCurrentSessionParts: () => any[];
  setSavedSessions: (sessions: any[]) => void;
  setSavedGames: (games: any[]) => void;
  getTeamSnapshotForCompliance: (teamName: string) => any;
  getScrimmagePoolPlayers: (part: any) => any[];
  syncPlayerToPermanentRegistry: (p: any, teamName: string) => void;
  syncMasterRosterToGameDay: (opts?: any) => void;
  saveGovernanceLocalStores: () => void;
  persistCurrentTeamState: (opts?: any) => void;
  renderDocGovernanceSettings: () => void;
  renderRoster: () => void;
  renderCalendar: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  renderSessionParts: () => void;
  markGameDirty: (dirty: boolean) => void;
  markSessionDirty: (dirty: boolean) => void;
  showToast: (msg: string) => void;
}

export function initSeasonAndCallUpModals(ctx: SeasonAndCallUpContext): {
  closeSeasonModal: () => void;
  closeCallUpModal: () => void;
} {
  const seasonModal = document.getElementById('seasonManagerModal');
  const seasonBody = document.getElementById('seasonManagerBody');
  const closeSeasonModalBtn = document.getElementById('closeSeasonManagerModalBtn');
  const doneSeasonModalBtn = document.getElementById('doneSeasonManagerModalBtn');
  const closeSeasonModal = () => { if (seasonModal) seasonModal.classList.remove('open'); };

  const renderSeasonManagerModal = () => {
    if (!seasonBody) return;
    const seasonsReg = ctx.getSeasonsRegistry();
    const archivedSnaps = ctx.getArchivedSeasonSnapshots();
    const permReg = ctx.getPermanentPlayersRegistry();
    const activeSid = (seasonsReg && seasonsReg.activeSeasonId) || computeDefaultSeasonCode();
    const archivedKeys = Object.keys(archivedSnaps || {}).sort((a, b) => b.localeCompare(a));
    const permCount = Object.keys(permReg || {}).length;
    const suggestedNext = (() => {
      const m = activeSid.match(/^(\d{4})-(\d{4})$/);
      if (m) return (parseInt(m[1], 10) + 1) + '-' + (parseInt(m[2], 10) + 1);
      return (new Date().getFullYear()) + '-' + (new Date().getFullYear() + 1);
    })();

    seasonBody.innerHTML =
      '<div style="background:#eff6ff;border:1px solid #93c5fd;border-radius:10px;padding:12px;">' +
        '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">' +
          '<div>' +
            '<div style="font-size:0.7rem;font-weight:800;color:#1e4e8c;text-transform:uppercase;">Active Club Season</div>' +
            '<div style="font-size:1.05rem;font-weight:900;color:#0A2647;">' + escapeHtml(activeSid) + ' Season</div>' +
          '</div>' +
          '<span class="badge badge-emerald">' + permCount + ' Permanent Player IDPs Indexed</span>' +
        '</div>' +
      '</div>' +
      (ctx.getIsClubAdmin()
        ? '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:12px;">' +
            '<div style="font-size:0.84rem;font-weight:900;color:#0A2647;margin-bottom:4px;">Year-End Rollover &amp; Archive</div>' +
            '<div style="font-size:0.75rem;color:#475569;margin-bottom:8px;">Saves read-only snapshots of all club rosters, evaluations, games, and sessions under <strong>' + escapeHtml(activeSid) + '</strong>, syncs every player\'s permanent Multi-Year IDP record, and activates the new season.</div>' +
            '<div style="display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px;">' +
              '<div style="flex:1;min-width:170px;">' +
                '<label class="label" for="nextSeasonIdInput">New Season Label / ID</label>' +
                '<input type="text" id="nextSeasonIdInput" class="input" value="' + escapeHtml(suggestedNext) + '" placeholder="e.g. 2027-2028">' +
              '</div>' +
              '<label style="display:flex;align-items:center;gap:5px;font-size:0.75rem;font-weight:700;color:#334155;padding-bottom:7px;">' +
                '<input type="checkbox" id="rolloverResetEvalsCheckbox"> Reset current team evals/attendance for fresh season' +
              '</label>' +
              '<button type="button" class="btn btn-primary btn-sm" id="executeSeasonRolloverBtn" style="height:36px;">Archive ' + escapeHtml(activeSid) + ' &amp; Start Rollover</button>' +
            '</div>' +
          '</div>'
        : '') +
      '<div>' +
        '<div style="font-size:0.76rem;font-weight:900;text-transform:uppercase;color:#475569;margin-bottom:6px;">Archived Season Snapshots (' + archivedKeys.length + ')</div>' +
        (archivedKeys.length === 0
          ? '<div style="font-size:0.76rem;color:#64748b;padding:12px;border:1px dashed #cbd5e1;border-radius:9px;text-align:center;">No seasons archived yet.</div>'
          : archivedKeys.map(sKey => {
              const arch = archivedSnaps[sKey];
              const teamNames = Object.keys((arch && arch.teams) || {});
              return '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;margin-bottom:8px;">' +
                '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">' +
                  '<div><span class="badge badge-navy">' + escapeHtml(sKey) + '</span> <strong style="font-size:0.84rem;color:#0A2647;margin-left:4px;">' + escapeHtml(arch.seasonLabel || (sKey + ' Season')) + '</strong></div>' +
                  '<span style="font-size:0.7rem;color:#64748b;">Archived ' + (arch.archivedAt ? new Date(arch.archivedAt).toLocaleDateString() : '') + '</span>' +
                '</div>' +
                '<div style="display:flex;flex-direction:column;gap:5px;">' +
                  teamNames.map(tn => {
                    const tInfo = arch.teams[tn] || {};
                    const rosCount = Array.isArray(tInfo.roster) ? tInfo.roster.length : 0;
                    return '<div style="font-size:0.75rem;background:#f8fafc;border:1px solid #e2e8f0;border-radius:7px;padding:5px 8px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
                      '<strong>' + escapeHtml(tn) + '</strong>' +
                      '<span style="color:#475569;">' + rosCount + ' Players &bull; ' + (tInfo.savedSessionsCount || 0) + ' Sessions &bull; ' + (tInfo.savedGamesCount || 0) + ' Games</span>' +
                    '</div>';
                  }).join('') +
                '</div>' +
              '</div>';
            }).join('')
        ) +
      '</div>';

    const execBtn = document.getElementById('executeSeasonRolloverBtn');
    if (execBtn) {
      execBtn.onclick = () => {
        const nextId = ((document.getElementById('nextSeasonIdInput') as HTMLInputElement | null)?.value || '').trim();
        if (!nextId) return ctx.showToast('Enter a new Season ID (e.g. 2027-2028).');
        if (nextId === activeSid) return ctx.showToast('New Season ID must differ from active season ' + activeSid + '.');
        const resetFresh = Boolean((document.getElementById('rolloverResetEvalsCheckbox') as HTMLInputElement | null)?.checked);

        const teamSnaps: Record<string, any> = {};
        ctx.getClubTeamsRegistry().forEach(ct => {
          const snap = ctx.getTeamSnapshotForCompliance(ct.name) || { sessions: [], games: [], roster: [] };
          const rList = (Array.isArray(snap.roster) ? snap.roster : []).map((p: any) => {
            const norm = normalizePlayerAttendanceModel(JSON.parse(JSON.stringify(p)));
            ctx.syncPlayerToPermanentRegistry(norm, ct.name);
            return norm;
          });
          teamSnaps[ct.name] = {
            roster: rList,
            savedSessionsCount: Array.isArray(snap.sessions) ? snap.sessions.length : 0,
            savedGamesCount: Array.isArray(snap.games) ? snap.games.length : 0
          };
        });

        const curUser = ctx.getCurrentUser();
        archivedSnaps[activeSid] = {
          seasonId: activeSid,
          seasonLabel: activeSid + ' Season',
          archivedAt: Date.now(),
          archivedBy: (curUser && curUser.email) || CLUB_ADMIN_EMAIL,
          teams: teamSnaps
        };

        if (!Array.isArray(seasonsReg.seasons)) seasonsReg.seasons = [];
        seasonsReg.seasons.forEach((s: any) => { if (s.id === activeSid) s.status = 'archived'; });
        if (!seasonsReg.seasons.some((s: any) => s.id === nextId)) {
          seasonsReg.seasons.unshift({
            id: nextId,
            label: nextId + ' Season',
            startDate: getLocalTodayIso(),
            endDate: '',
            status: 'active',
            createdAt: Date.now()
          });
        }
        seasonsReg.activeSeasonId = nextId;
        seasonsReg.updatedAt = Date.now();

        if (resetFresh) {
          ctx.getRosterPlayers().forEach(p => {
            p.evaluations = {};
            p.attendanceHistory = [];
            p.developmentGoals = [];
            p.attendanceStatus = 'present';
            p.present = true;
            p.absenceReason = '';
          });
          ctx.setSavedSessions([]);
          ctx.setSavedGames([]);
          ctx.syncMasterRosterToGameDay({ syncAttendanceFromMaster: true });
        }

        ctx.saveGovernanceLocalStores();
        ctx.persistCurrentTeamState({ immediate: true });
        ctx.renderDocGovernanceSettings();
        ctx.renderRoster();
        ctx.renderCalendar();
        renderSeasonManagerModal();
        ctx.showToast('Archived ' + activeSid + ' & rolled club into ' + nextId + ' Season!');
      };
    }
  };

  const openSeasonModal = () => {
    if (!seasonModal) return;
    renderSeasonManagerModal();
    seasonModal.classList.add('open');
  };
  const openSeasonBtn1 = document.getElementById('openSeasonManagerModalBtn');
  const openSeasonBtn2 = document.getElementById('settingsOpenSeasonModalBtn');
  if (openSeasonBtn1) openSeasonBtn1.onclick = openSeasonModal;
  if (openSeasonBtn2) openSeasonBtn2.onclick = openSeasonModal;
  if (closeSeasonModalBtn) closeSeasonModalBtn.onclick = closeSeasonModal;
  if (doneSeasonModalBtn) doneSeasonModalBtn.onclick = closeSeasonModal;
  if (seasonModal) seasonModal.addEventListener('click', (e) => { if (e.target === seasonModal) closeSeasonModal(); });

  const callUpModal = document.getElementById('clubCallUpModal');
  const callUpSrcSel = document.getElementById('clubCallUpSourceTeamSelect') as HTMLSelectElement | null;
  const callUpSearchInp = document.getElementById('clubCallUpSearchInput') as HTMLInputElement | null;
  const callUpListEl = document.getElementById('clubCallUpPlayersList');
  const closeCallUpBtn = document.getElementById('closeClubCallUpModalBtn');
  const doneCallUpBtn = document.getElementById('doneClubCallUpModalBtn');
  let callUpTargetMode = 'gameday';
  let callUpTargetPartIdx = -1;

  const closeCallUpModal = () => {
    if (callUpModal) callUpModal.classList.remove('open');
    callUpTargetPartIdx = -1;
  };

  const getCrossTeamClubPlayers = (sourceTeamFilter: string) => {
    const out: any[] = [];
    const activeTeam = ctx.getActiveTeamName();
    ctx.getClubTeamsRegistry().forEach(ct => {
      if (!ct || !ct.name || ct.name === activeTeam) return;
      if (sourceTeamFilter && sourceTeamFilter !== 'ALL' && ct.name !== sourceTeamFilter) return;
      const snap = ctx.getTeamSnapshotForCompliance(ct.name);
      const list = (snap && Array.isArray(snap.roster)) ? snap.roster : [];
      list.forEach((p: any) => {
        if (!p || !p.name) return;
        out.push({
          name: p.name,
          jerseyNumber: p.jerseyNumber || '',
          positions: Array.isArray(p.positions) ? p.positions : [],
          preferredFoot: p.preferredFoot || '',
          fitnessStatus: p.fitnessStatus || 'fit',
          homeTeam: ct.name
        });
      });
    });
    return out;
  };

  const renderCallUpPlayersList = () => {
    if (!callUpListEl) return;
    const srcTeam = (callUpSrcSel && callUpSrcSel.value) || 'ALL';
    const q = (callUpSearchInp && callUpSearchInp.value || '').trim().toLowerCase();
    const candidates = getCrossTeamClubPlayers(srcTeam).filter(c => {
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || (c.positions || []).join(' ').toLowerCase().includes(q) || c.homeTeam.toLowerCase().includes(q);
    });

    if (candidates.length === 0) {
      callUpListEl.innerHTML = '<div style="font-size:0.76rem;color:#64748b;padding:16px;text-align:center;border:1px dashed #cbd5e1;border-radius:9px;">No players found on other club team rosters yet. Open another team tab once or ensure rosters are populated.</div>';
      return;
    }

    const parts = ctx.getCurrentSessionParts();
    const gameRoster = ctx.getGameRosterPlayers();
    callUpListEl.innerHTML = candidates.map((c, idx) => {
      const alreadyAdded = callUpTargetMode === 'gameday'
        ? gameRoster.some(gp => String(gp.name || '').trim().toLowerCase() === c.name.trim().toLowerCase())
        : (parts[callUpTargetPartIdx] && ctx.getScrimmagePoolPlayers(parts[callUpTargetPartIdx]).some(sp => sp.name.toLowerCase() === c.name.trim().toLowerCase()));
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:9px;padding:8px 10px;">' +
        '<div style="flex:1;min-width:180px;">' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<strong style="font-size:0.84rem;color:#0A2647;">' + (c.jerseyNumber ? ('#' + escapeHtml(c.jerseyNumber) + ' ') : '') + escapeHtml(c.name) + '</strong>' +
            '<span class="callup-badge">' + escapeHtml(c.homeTeam) + '</span>' +
            ((c.positions && c.positions.length) ? '<span class="pos-pill">' + escapeHtml(c.positions.join('/')) + '</span>' : '') +
          '</div>' +
        '</div>' +
        '<button type="button" class="btn btn-sm ' + (alreadyAdded ? 'btn-outline' : 'btn-primary') + ' add-club-callup-player-btn" data-cidx="' + idx + '"' + (alreadyAdded ? ' disabled' : '') + '>' + (alreadyAdded ? 'Added ✓' : '+ Call Up') + '</button>' +
      '</div>';
    }).join('');

    callUpListEl.querySelectorAll('.add-club-callup-player-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => {
        const c = candidates[parseInt(btn.getAttribute('data-cidx') || '0', 10)];
        if (!c) return;
        if (callUpTargetMode === 'gameday') {
          const callUpRec = normalizePlayerAttendanceModel({
            id: 'callup_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
            name: c.name,
            jerseyNumber: c.jerseyNumber,
            positions: [...c.positions],
            preferredFoot: c.preferredFoot,
            fitnessStatus: c.fitnessStatus,
            present: true,
            attendanceStatus: 'present',
            gameOnly: true,
            isCallUp: true,
            homeTeam: c.homeTeam
          });
          ctx.getGameRosterPlayers().push(callUpRec);
          ctx.markGameDirty(true);
          ctx.persistCurrentTeamState();
          ctx.renderGameRoster();
          ctx.renderGamePitch();
          renderCallUpPlayersList();
          ctx.showToast('Called up ' + c.name + ' from ' + c.homeTeam + ' for today\'s match!');
        } else {
          const part = ctx.getCurrentSessionParts()[callUpTargetPartIdx];
          if (!part) return;
          if (!Array.isArray(part.scrimmageGuests)) part.scrimmageGuests = [];
          part.scrimmageGuests.push({
            id: 'callup_' + Date.now(),
            name: c.name,
            positions: [...c.positions],
            preferredFoot: c.preferredFoot,
            isCallUp: true,
            homeTeam: c.homeTeam
          });
          ctx.markSessionDirty(true);
          ctx.renderSessionParts();
          renderCallUpPlayersList();
          ctx.showToast('Called up ' + c.name + ' from ' + c.homeTeam + ' to scrimmage bench!');
        }
      };
    });
  };

  (globalThis as any).openClubCallUpModal = (mode: string, partIdx = -1) => {
    if (!callUpModal) return;
    callUpTargetMode = mode === 'scrimmage' ? 'scrimmage' : 'gameday';
    callUpTargetPartIdx = partIdx;
    const titleEl = document.getElementById('clubCallUpModalTitle');
    if (titleEl) {
      titleEl.textContent = callUpTargetMode === 'scrimmage'
        ? 'Borrow Club Player for Scrimmage Only'
        : 'Borrow Club Player for Matchday Only';
    }
    const activeTeam = ctx.getActiveTeamName();
    const otherTeams = ctx.getClubTeamsRegistry().filter(ct => ct && ct.name && ct.name !== activeTeam);
    if (callUpSrcSel) {
      callUpSrcSel.innerHTML = '<option value="ALL">All Other Club Teams (' + otherTeams.length + ')</option>' +
        otherTeams.map(ct => '<option value="' + escapeHtml(ct.name) + '">' + escapeHtml(ct.name) + '</option>').join('');
    }
    if (callUpSearchInp) callUpSearchInp.value = '';
    renderCallUpPlayersList();
    callUpModal.classList.add('open');
  };

  const openGameCallUpBtn = document.getElementById('openGameCallUpModalBtn');
  if (openGameCallUpBtn) openGameCallUpBtn.onclick = () => (globalThis as any).openClubCallUpModal('gameday', -1);
  if (callUpSrcSel) callUpSrcSel.onchange = renderCallUpPlayersList;
  if (callUpSearchInp) callUpSearchInp.oninput = renderCallUpPlayersList;
  if (closeCallUpBtn) closeCallUpBtn.onclick = closeCallUpModal;
  if (doneCallUpBtn) doneCallUpBtn.onclick = closeCallUpModal;
  if (callUpModal) callUpModal.addEventListener('click', (e) => { if (e.target === callUpModal) closeCallUpModal(); });

  return {
    closeSeasonModal,
    closeCallUpModal
  };
}
