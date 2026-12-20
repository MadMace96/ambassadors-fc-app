import type { ClubNotificationKind, MatchStatTag } from '../../shared/contracts.ts';
import { FORMATIONS } from '../../shared/constants.ts';
import {
  assignPlayersToSlotsByPosition,
  createDefaultSetPieces,
  formatPlayerShortName,
  getLocalTodayIso,
  isTrainOnlyPlayer,
  normalizePlayerAttendanceModel,
  parseSingleRosterEntry
} from '../../shared/utils/index.ts';
import { bindMatchClockControls } from './clock.ts';
import { getEligibleGameDayPlayers } from './pitchRenderer.ts';
import { rememberActiveGameIdForTeam } from './liveStatsPersistence.ts';
import { initGamedayBannerUi, isGameDayReadOnly } from './gamedayBannerUi.ts';
import { applyPreservedHalfMeta, bindHalfSelectorAndEndBtn } from './gameStateRuntimeBridge.ts';
import { mountRichTextTextarea } from '../session-builder/bulletEditor.ts';
import { openCustomConfirmModal } from '../../core/uiFeedback.ts';

export interface GameDayDomContext {
  getActiveTeamName: () => string;
  getCurrentEditingGameId: () => string | null;
  setCurrentEditingGameId: (id: string | null) => void;
  getSavedGames: () => any[];
  getRosterPlayers: () => any[];
  getGameRosterPlayers: () => any[];
  getGameLineups: () => Record<number, any[]>;
  getGameSubLogs: () => any[];
  getGameMatchStatTags?: () => MatchStatTag[];
  getIncludeTrainOnlyInGame?: () => boolean;
  setIncludeTrainOnlyInGame?: (val: boolean) => void;
  getActiveHalf: () => number;
  setActiveHalf: (half: number) => void;
  getOpponentFormation: () => string;
  setOpponentFormation: (fmt: string) => void;
  getShowOpponentOverlay: () => boolean;
  setShowOpponentOverlay: (show: boolean) => void;
  getGameSetPieces: () => any;
  setGameSetPieces: (sp: any) => void;
  getActiveSetPieceScenario: () => string;
  setActiveSetPieceScenario: (scen: string) => void;
  getMatchClockSeconds: () => number;
  setMatchClockSeconds: (s: number) => void;
  getMatchClockInitialSeconds: () => number;
  setMatchClockInitialSeconds: (s: number) => void;
  getMatchClockInterval: () => ReturnType<typeof setInterval> | null;
  setMatchClockInterval: (iv: ReturnType<typeof setInterval> | null) => void;
  markGameDirty: (dirty: boolean) => void;
  renderSessionGameNotesBanner: () => void;
  renderGamePitch: () => void;
  renderGameRoster: () => void;
  renderSubLogList: () => void;
  renderSetPieceLab: () => void;
  renderCalendar: () => void;
  renderRoster: () => void;
  updateMatchClockDisplay: () => void;
  stopMatchClock: (reason?: 'paused' | 'completed' | 'reset') => void;
  onEndActiveHalf?: () => void;
  getGameCompletedHalves?: () => number[];
  resetGamePlannerToBlank: () => void;
  openDeleteCalendarEventModal: (kind: 'session' | 'game', id: string) => void;
  recordEventAttendanceSnapshot: (meta: any) => void;
  syncMasterRosterToGameDay: (opts?: any) => void;
  persistCurrentTeamState: (opts?: any) => void;
  publishActivityNotification?: (input: {
    kind: ClubNotificationKind;
    teamName: string;
    entityId: string;
    entityType: 'session' | 'game';
    title: string;
    eventDate: string;
    eventTime?: string;
    location?: string;
  }) => void;
  openLargeGamePitchModal?: () => void;
  showToast: (msg: string) => void;
}

export function initGameDayDomHandlers(ctx: GameDayDomContext): void {
  initGamedayBannerUi();
  ['halftimeTalkInput', 'postGameNotesInput', 'setPieceNotesInput'].forEach(id => {
    mountRichTextTextarea(id, { minHeight: 78 });
  });

  ['gameOpponentInput', 'gameDateInput', 'gameTimeInput', 'gameLocationInput', 'gameGoalsForInput', 'gameGoalsAgainstInput', 'halftimeTalkInput', 'postGameNotesInput'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
        if (isGameDayReadOnly() && id !== 'gameGoalsForInput' && id !== 'gameGoalsAgainstInput') return;
        ctx.markGameDirty(true);
        if (id === 'halftimeTalkInput' || id === 'postGameNotesInput') {
          ctx.renderSessionGameNotesBanner();
        }
      });
      if (id === 'gameGoalsForInput' || id === 'gameGoalsAgainstInput') {
        el.addEventListener('change', () => {
          const curId = ctx.getCurrentEditingGameId();
          const saved = curId ? ctx.getSavedGames().find(g => g && g.id === curId) : null;
          if (saved) {
            saved.goalsFor = parseInt((document.getElementById('gameGoalsForInput') as HTMLInputElement | null)?.value || '0', 10) || 0;
            saved.goalsAgainst = parseInt((document.getElementById('gameGoalsAgainstInput') as HTMLInputElement | null)?.value || '0', 10) || 0;
            saved.updatedAt = Date.now();
            ctx.persistCurrentTeamState();
          }
        });
      }
    }
  });

  const saveGameBtn = document.getElementById('saveGameBtn');
  if (saveGameBtn) {
    saveGameBtn.onclick = () => {
      const activeTeam = ctx.getActiveTeamName();
      if (!activeTeam) return ctx.showToast('Join a team first to save games.');
      const includeTrainOnly = Boolean(ctx.getIncludeTrainOnlyInGame && ctx.getIncludeTrainOnlyInGame());
      const attendanceSnapshot = getEligibleGameDayPlayers(ctx.getGameRosterPlayers(), includeTrainOnly).map(p => {
        normalizePlayerAttendanceModel(p);
        return {
          name: p.name,
          status: p.attendanceStatus,
          reason: p.attendanceStatus === 'present' ? '' : (p.absenceReason || '')
        };
      });

      const savedGames = ctx.getSavedGames();
      const targetGameId = ctx.getCurrentEditingGameId() || ('game_' + Date.now());
      const existingIdx = savedGames.findIndex(g => g.id === targetGameId);
      const prevGame = existingIdx >= 0 ? savedGames[existingIdx] : null;
      const shouldNotifyGame = !prevGame || !prevGame.notifiedScheduledAt;

      const gameRecord: Record<string, any> = {
        id: targetGameId,
        team: activeTeam,
        opponent: ((document.getElementById('gameOpponentInput') as HTMLInputElement | null)?.value || 'Opponent FC').trim(),
        date: (document.getElementById('gameDateInput') as HTMLInputElement | null)?.value || getLocalTodayIso(),
        time: (document.getElementById('gameTimeInput') as HTMLInputElement | null)?.value || '10:00 AM',
        location: (document.getElementById('gameLocationInput') as HTMLInputElement | null)?.value || 'Field 1',
        goalsFor: parseInt((document.getElementById('gameGoalsForInput') as HTMLInputElement | null)?.value || '0', 10) || 0,
        goalsAgainst: parseInt((document.getElementById('gameGoalsAgainstInput') as HTMLInputElement | null)?.value || '0', 10) || 0,
        formation: (document.getElementById('gameFormationSelect') as HTMLSelectElement | null)?.value || '4-4-2 Flat',
        opponentFormation: ctx.getOpponentFormation() || '4-3-3',
        showOpponentOverlay: Boolean(ctx.getShowOpponentOverlay()),
        setPieces: JSON.parse(JSON.stringify(ctx.getGameSetPieces() || createDefaultSetPieces())),
        lineups: JSON.parse(JSON.stringify(ctx.getGameLineups())),
        subLogs: JSON.parse(JSON.stringify(ctx.getGameSubLogs())),
        matchStatTags: JSON.parse(JSON.stringify(ctx.getGameMatchStatTags ? ctx.getGameMatchStatTags() : [])),
        includeTrainOnlyOverride: Boolean(ctx.getIncludeTrainOnlyInGame && ctx.getIncludeTrainOnlyInGame()),
        halftimeTalk: (document.getElementById('halftimeTalkInput') as HTMLTextAreaElement | null)?.value || '',
        postGameNotes: (document.getElementById('postGameNotesInput') as HTMLTextAreaElement | null)?.value || '',
        notifiedScheduledAt: shouldNotifyGame ? Date.now() : (prevGame && prevGame.notifiedScheduledAt ? prevGame.notifiedScheduledAt : 0),
        updatedAt: Date.now(),
        attendanceSnapshot
      };
      applyPreservedHalfMeta(gameRecord, prevGame);
      if (existingIdx >= 0) savedGames[existingIdx] = gameRecord;
      else savedGames.push(gameRecord);
      ctx.setCurrentEditingGameId(gameRecord.id);
      rememberActiveGameIdForTeam(activeTeam, gameRecord.id);
      if (shouldNotifyGame && typeof ctx.publishActivityNotification === 'function') {
        ctx.publishActivityNotification({
          kind: 'game_scheduled',
          teamName: activeTeam,
          entityId: gameRecord.id,
          entityType: 'game',
          title: 'Game vs ' + gameRecord.opponent,
          eventDate: gameRecord.date,
          eventTime: gameRecord.time,
          location: gameRecord.location
        });
      }

      ctx.recordEventAttendanceSnapshot({
        eventId: gameRecord.id,
        eventType: 'game',
        title: 'Match vs ' + gameRecord.opponent,
        date: gameRecord.date,
        includeTrainOnly
      });

      ctx.markGameDirty(false);
      ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderCalendar();
      ctx.renderRoster();
      ctx.renderSessionGameNotesBanner();
      ctx.showToast('Game vs ' + gameRecord.opponent + ' & attendance saved!');
    };
  }

  const newBlankGameBtn = document.getElementById('newBlankGameBtn');
  if (newBlankGameBtn) {
    newBlankGameBtn.onclick = () => {
      if (isGameDayReadOnly()) return;
      rememberActiveGameIdForTeam(ctx.getActiveTeamName(), null);
      ctx.resetGamePlannerToBlank();
      ctx.showToast('New blank Game Day sheet ready!');
    };
  }

  const deleteCurrentGameBtn = document.getElementById('deleteCurrentGameBtn');
  if (deleteCurrentGameBtn) {
    deleteCurrentGameBtn.onclick = () => {
      if (isGameDayReadOnly()) return;
      const id = ctx.getCurrentEditingGameId();
      if (!id) return ctx.showToast('No saved calendar game selected.');
      openCustomConfirmModal({
        title: 'Delete Game',
        message: 'Are you sure you want to delete this game?',
        confirmLabel: 'Delete Game',
        cancelLabel: 'Cancel',
        confirmBtnClass: 'btn btn-danger btn-sm',
        onConfirm: () => {
          ctx.openDeleteCalendarEventModal('game', id);
        }
      });
    };
  }

  const copyLastGameLineupBtn = document.getElementById('copyLastGameLineupBtn');
  if (copyLastGameLineupBtn) {
    copyLastGameLineupBtn.onclick = () => {
      if (isGameDayReadOnly()) return;
      const savedGames = ctx.getSavedGames();
      const curId = ctx.getCurrentEditingGameId();
      const candidates = savedGames.filter(g => g && g.lineups && g.id !== curId);
      const sourceGame = candidates.length > 0
        ? candidates[candidates.length - 1]
        : (savedGames.length > 0 ? savedGames[savedGames.length - 1] : null);
      if (!sourceGame || !sourceGame.lineups) {
        return ctx.showToast('No previous saved game lineup found for ' + ctx.getActiveTeamName() + '.');
      }
      if (sourceGame.formation) {
        const formSelEl = document.getElementById('gameFormationSelect') as HTMLSelectElement | null;
        if (formSelEl) formSelEl.value = sourceGame.formation;
      }
      const copiedLineups = JSON.parse(JSON.stringify(sourceGame.lineups));
      const curLineups = ctx.getGameLineups();
      curLineups[1] = copiedLineups[1] || [];
      curLineups[2] = copiedLineups[2] || [];
      const includeTrainOnly = Boolean(ctx.getIncludeTrainOnlyInGame && ctx.getIncludeTrainOnlyInGame());
      const eligiblePlayers = getEligibleGameDayPlayers(ctx.getGameRosterPlayers(), includeTrainOnly);
      const availNames = new Set(
        eligiblePlayers
          .filter(p => (p.attendanceStatus || (p.present ? 'present' : 'unexcused')) === 'present')
          .map(p => p.name)
      );
      if (availNames.size > 0 || !includeTrainOnly) {
        [1, 2].forEach(h => {
          (curLineups[h] || []).forEach(slot => {
            if (slot.playerName && !availNames.has(slot.playerName)) {
              slot.playerName = '';
            }
          });
        });
      }
      ctx.markGameDirty(true);
      ctx.renderGamePitch();
      ctx.showToast('Copied 1st & 2nd Half lineups from vs ' + (sourceGame.opponent || 'Previous Match') + '!');
    };
  }

  bindMatchClockControls(ctx);
  bindHalfSelectorAndEndBtn(ctx);

  const formSel = document.getElementById('gameFormationSelect') as HTMLSelectElement | null;
  if (formSel) {
    formSel.onchange = function() {
      if (isGameDayReadOnly()) return;
      const slots = FORMATIONS[(this as HTMLSelectElement).value] || FORMATIONS['4-4-2 Flat'];
      const curHalf = ctx.getActiveHalf();
      const curLineups = ctx.getGameLineups();
      const prevNames = (curLineups[curHalf] || []).map(t => t.playerName).filter(Boolean);
      const nextSlots = slots.map((s, i) => ({
        id: 'h' + curHalf + '_' + i,
        pos: s.pos,
        x: s.x,
        y: s.y,
        playerName: ''
      }));
      if (prevNames.length > 0) {
        const gameRoster = ctx.getGameRosterPlayers();
        const prevPlayerObjs = prevNames.map(n => gameRoster.find(p => p.name === n) || { name: n, positions: [] });
        assignPlayersToSlotsByPosition(nextSlots, prevPlayerObjs);
      }
      curLineups[curHalf] = nextSlots;
      ctx.markGameDirty(true);
      ctx.renderGamePitch();
    };
  }

  const autoFillBtn = document.getElementById('autoFillGameHalfBtn');
  if (autoFillBtn) {
    autoFillBtn.onclick = () => {
      if (isGameDayReadOnly()) return;
      const curHalf = ctx.getActiveHalf();
      const includeTrainOnly = Boolean(ctx.getIncludeTrainOnlyInGame && ctx.getIncludeTrainOnlyInGame());
      const gameRoster = getEligibleGameDayPlayers(ctx.getGameRosterPlayers(), includeTrainOnly);
      const present = gameRoster.filter(p => (p.attendanceStatus || (p.present ? 'present' : 'unexcused')) === 'present');
      const skipped = present.filter(p => p.fitnessStatus === 'injured' || p.fitnessStatus === 'out_of_town');
      const eligible = present
        .filter(p => p.fitnessStatus !== 'injured' && p.fitnessStatus !== 'out_of_town')
        .sort((a, b) => {
          const rankA = (a.fitnessStatus === 'limited') ? 1 : 0;
          const rankB = (b.fitnessStatus === 'limited') ? 1 : 0;
          return rankA - rankB;
        });
      const slots = ctx.getGameLineups()[curHalf] || [];
      assignPlayersToSlotsByPosition(slots, eligible);
      ctx.markGameDirty(true);
      ctx.renderGamePitch();
      const msg = skipped.length > 0
        ? ('Auto-filled ' + curHalf + (curHalf === 1 ? 'st' : 'nd') + ' Half (prioritized Fit players & skipped ' + skipped.length + ' Injured/Out)')
        : ('Auto-filled ' + curHalf + (curHalf === 1 ? 'st' : 'nd') + ' Half matching player positions!');
      ctx.showToast(msg);
    };
  }

  const copyH1H2Btn = document.getElementById('copyHalf1ToHalf2Btn');
  if (copyH1H2Btn) {
    copyH1H2Btn.onclick = () => {
      if (isGameDayReadOnly()) return;
      const curLineups = ctx.getGameLineups();
      curLineups[2] = JSON.parse(JSON.stringify(curLineups[1]));
      ctx.setActiveHalf(2);
      ctx.markGameDirty(true);
      document.getElementById('selectHalf2Btn')?.click();
      ctx.showToast('Copied 1st Half lineup to 2nd Half!');
    };
  }

  const clearPlaceholdersBtn = document.getElementById('clearGamePlaceholdersBtn');
  if (clearPlaceholdersBtn) {
    clearPlaceholdersBtn.onclick = () => {
      if (isGameDayReadOnly()) return;
      const curHalf = ctx.getActiveHalf();
      const formVal = (document.getElementById('gameFormationSelect') as HTMLSelectElement | null)?.value || '4-4-2 Flat';
      const slots = FORMATIONS[formVal] || FORMATIONS['4-4-2 Flat'];
      ctx.getGameLineups()[curHalf] = slots.map((s, i) => ({ id: 'h' + curHalf + '_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' }));
      ctx.markGameDirty(true);
      ctx.renderGamePitch();
      ctx.showToast('Reset ' + curHalf + (curHalf === 1 ? 'st' : 'nd') + ' Half to clean position placeholders!');
    };
  }

  document.getElementById('tab-gameday')?.classList.remove('gd-landscape-expanded');

  const largeGamePitchBtn = document.getElementById('openLargeGamePitchBtn');
  if (largeGamePitchBtn) largeGamePitchBtn.onclick = () => { if (typeof ctx.openLargeGamePitchModal === 'function') ctx.openLargeGamePitchModal(); };

  const logSubBtn = document.getElementById('logSubBtn');
  if (logSubBtn) {
    logSubBtn.onclick = () => {
      if (isGameDayReadOnly()) return;
      const rawMin = ((document.getElementById('subMinuteInput') as HTMLInputElement | null)?.value || '').trim();
      const liveSecs = Math.max(0, Math.floor(ctx.getMatchClockSeconds() || 0));
      const isClockActive = Boolean(ctx.getMatchClockInterval()) || liveSecs > 0;
      const parsedMmSs = rawMin.match(/(\d+)\s*:\s*(\d{1,2})/);
      const parsedMins = rawMin.match(/(\d+)/);
      const tsSecs = parsedMmSs
        ? parseInt(parsedMmSs[1], 10) * 60 + parseInt(parsedMmSs[2], 10)
        : isClockActive && !rawMin
          ? liveSecs
          : parsedMins
            ? parseInt(parsedMins[1], 10) * 60
            : isClockActive
              ? liveSecs
              : 15 * 60;
      const min = rawMin || (isClockActive ? Math.floor(liveSecs / 60) + ':' + String(liveSecs % 60).padStart(2, '0') : "15'");
      const offName = (document.getElementById('subOffSelect') as HTMLSelectElement | null)?.value || '';
      const onName = (document.getElementById('subOnSelect') as HTMLSelectElement | null)?.value || '';
      if (!offName || !onName) return ctx.showToast('Select both Player OFF and Player ON.');
      const curHalf = ctx.getActiveHalf();
      const tokens = ctx.getGameLineups()[curHalf] || [];
      const targetSlot = tokens.find(t => t.playerName === offName);
      const slotPos = targetSlot?.pos ? String(targetSlot.pos).toUpperCase() : undefined;
      if (targetSlot) targetSlot.playerName = onName;
      ctx.getGameSubLogs().unshift({ kind: 'sub', minute: min, timestampSeconds: tsSecs, off: offName, on: onName, offPos: slotPos, onPos: slotPos, half: curHalf });
      ctx.markGameDirty(true);
      ctx.renderSubLogList();
      ctx.renderGamePitch();
      ctx.showToast('Subbed ' + formatPlayerShortName(onName) + ' ON for ' + formatPlayerShortName(offName) + ' (' + min + ')');
    };
  }

  const includeTrainOnlyChk = document.getElementById('includeTrainOnlyGameCheckbox') as HTMLInputElement | null;
  if (includeTrainOnlyChk) {
    includeTrainOnlyChk.onchange = () => {
      if (isGameDayReadOnly()) return;
      const enabled = Boolean(includeTrainOnlyChk.checked);
      if (typeof ctx.setIncludeTrainOnlyInGame === 'function') ctx.setIncludeTrainOnlyInGame(enabled);
      if (!enabled) {
        const trainOnlyNames = new Set(
          ctx.getGameRosterPlayers()
            .filter(p => isTrainOnlyPlayer(p))
            .map(p => String(p.name || '').trim().toLowerCase())
            .filter(Boolean)
        );
        if (trainOnlyNames.size > 0) {
          const curLineups = ctx.getGameLineups();
          [1, 2].forEach(h => {
            (curLineups[h] || []).forEach(slot => {
              if (slot.playerName && trainOnlyNames.has(String(slot.playerName).trim().toLowerCase())) {
                slot.playerName = '';
              }
            });
          });
        }
      }
      ctx.markGameDirty(true);
      ctx.persistCurrentTeamState();
      ctx.renderGameRoster();
      ctx.renderGamePitch();
      ctx.showToast(enabled ? 'Included Train-Only players for this match.' : 'Excluded Train-Only players from Game Day lineups.');
    };
  }

  const markAllGameBtn = document.getElementById('markAllGamePresentBtn');
  if (markAllGameBtn) {
    markAllGameBtn.onclick = () => {
      if (isGameDayReadOnly()) return;
      const includeTrainOnly = Boolean(ctx.getIncludeTrainOnlyInGame && ctx.getIncludeTrainOnlyInGame());
      getEligibleGameDayPlayers(ctx.getGameRosterPlayers(), includeTrainOnly).forEach(p => {
        p.present = true;
        p.attendanceStatus = 'present';
        p.absenceReason = '';
      });
      ctx.markGameDirty(true);
      ctx.persistCurrentTeamState();
      ctx.renderGameRoster();
      ctx.renderGamePitch();
    };
  }

  const copyRosterBtn = document.getElementById('copyTrainingRosterToGameBtn');
  if (copyRosterBtn) {
    copyRosterBtn.onclick = () => {
      if (isGameDayReadOnly()) return;
      ctx.syncMasterRosterToGameDay();
      const masterAttByName = new Map<string, any>();
      ctx.getRosterPlayers().forEach(mp => {
        normalizePlayerAttendanceModel(mp);
        masterAttByName.set(String(mp.name || '').trim().toLowerCase(), {
          attendanceStatus: mp.attendanceStatus,
          present: mp.present,
          absenceReason: mp.absenceReason || ''
        });
      });
      const curLineups = ctx.getGameLineups();
      ctx.getGameRosterPlayers().forEach(gp => {
        const found = masterAttByName.get(String(gp.name || '').trim().toLowerCase());
        if (found) {
          gp.attendanceStatus = found.attendanceStatus;
          gp.present = found.present;
          gp.absenceReason = found.absenceReason;
          if (!gp.present) {
            [1, 2].forEach(h => {
              (curLineups[h] || []).forEach(slot => {
                if (slot.playerName === gp.name) slot.playerName = '';
              });
            });
          }
        }
      });
      ctx.markGameDirty(true);
      ctx.persistCurrentTeamState();
      ctx.renderGameRoster();
      ctx.renderGamePitch();
      ctx.showToast('Matched Game Day availability to Training attendance!');
    };
  }

  const addGamePlayerBtn = document.getElementById('addGamePlayerBtn');
  const newGamePlayerInput = document.getElementById('newGamePlayerNameInput') as HTMLInputElement | null;
  if (addGamePlayerBtn && newGamePlayerInput) {
    const handleAddGamePlayer = () => {
      if (isGameDayReadOnly()) return;
      const parsed = parseSingleRosterEntry(newGamePlayerInput.value);
      if (!parsed) return;
      const gameOnlyPlayer = Object.assign({}, parsed, { gameOnly: true });
      ctx.getGameRosterPlayers().push(gameOnlyPlayer);
      newGamePlayerInput.value = '';
      ctx.markGameDirty(true);
      ctx.persistCurrentTeamState();
      ctx.renderGameRoster();
      ctx.renderGamePitch();
    };
    addGamePlayerBtn.onclick = handleAddGamePlayer;
    newGamePlayerInput.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddGamePlayer(); } };
  }

  const oppFormSelEl = document.getElementById('opponentFormationSelect') as HTMLSelectElement | null;
  if (oppFormSelEl) {
    oppFormSelEl.onchange = function() {
      if (isGameDayReadOnly()) return;
      ctx.setOpponentFormation((this as HTMLSelectElement).value || '4-3-3');
      ctx.markGameDirty(true);
      ctx.renderGamePitch();
    };
  }
  const toggleOppBtn = document.getElementById('toggleOpponentOverlayBtn');
  if (toggleOppBtn) {
    toggleOppBtn.onclick = () => {
      if (isGameDayReadOnly()) return;
      ctx.setShowOpponentOverlay(!ctx.getShowOpponentOverlay());
      ctx.markGameDirty(true);
      ctx.renderGamePitch();
    };
  }
  document.querySelectorAll('#setPieceScenarioTabs [data-setpiece]').forEach(btn => {
    (btn as HTMLElement).onclick = () => {
      ctx.setActiveSetPieceScenario(btn.getAttribute('data-setpiece') || 'att_corner');
      ctx.renderSetPieceLab();
    };
  });
  const spPitchEl = document.getElementById('setPieceMiniPitch');
  if (spPitchEl) {
    spPitchEl.onclick = (e) => {
      if (isGameDayReadOnly()) return;
      const target = e.target as HTMLElement | null;
      if (target && target.classList && target.classList.contains('set-piece-pin')) return;
      const rect = spPitchEl.getBoundingClientRect();
      const pctX = Math.max(8, Math.min(92, Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10));
      const pctY = Math.max(10, Math.min(90, Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10));
      let spMap = ctx.getGameSetPieces();
      if (!spMap || typeof spMap !== 'object') {
        spMap = createDefaultSetPieces();
        ctx.setGameSetPieces(spMap);
      }
      const sp = spMap[ctx.getActiveSetPieceScenario()];
      if (!Array.isArray(sp.pins)) sp.pins = [];
      const nextLbl = sp.pins.length === 0 ? 'Taker' : ('R' + sp.pins.length);
      sp.pins.push({ x: pctX, y: pctY, label: nextLbl });
      ctx.markGameDirty(true);
      ctx.renderSetPieceLab();
    };
  }
  const clearSpPinsBtn = document.getElementById('clearSetPiecePinsBtn');
  if (clearSpPinsBtn) {
    clearSpPinsBtn.onclick = () => {
      if (isGameDayReadOnly()) return;
      const spMap = ctx.getGameSetPieces();
      const scen = ctx.getActiveSetPieceScenario();
      if (spMap && spMap[scen]) {
        spMap[scen].pins = [];
        ctx.markGameDirty(true);
        ctx.renderSetPieceLab();
      }
    };
  }
  const spPrimarySel = document.getElementById('setPiecePrimaryTakerSelect') as HTMLSelectElement | null;
  if (spPrimarySel) {
    spPrimarySel.onchange = () => {
      if (isGameDayReadOnly()) return;
      const spMap = ctx.getGameSetPieces();
      const scen = ctx.getActiveSetPieceScenario();
      if (spMap && spMap[scen]) {
        spMap[scen].primaryTaker = spPrimarySel.value;
        ctx.markGameDirty(true);
      }
    };
  }
  const spBackupSel = document.getElementById('setPieceBackupTakerSelect') as HTMLSelectElement | null;
  if (spBackupSel) {
    spBackupSel.onchange = () => {
      if (isGameDayReadOnly()) return;
      const spMap = ctx.getGameSetPieces();
      const scen = ctx.getActiveSetPieceScenario();
      if (spMap && spMap[scen]) {
        spMap[scen].backupTaker = spBackupSel.value;
        ctx.markGameDirty(true);
      }
    };
  }
  const spRolesInp = document.getElementById('setPieceTargetPlayersInput') as HTMLInputElement | null;
  if (spRolesInp) {
    spRolesInp.oninput = () => {
      if (isGameDayReadOnly()) return;
      const spMap = ctx.getGameSetPieces();
      const scen = ctx.getActiveSetPieceScenario();
      if (spMap && spMap[scen]) {
        spMap[scen].targetRoles = spRolesInp.value;
        ctx.markGameDirty(true);
      }
    };
  }
  const spNotesInp = document.getElementById('setPieceNotesInput') as HTMLTextAreaElement | null;
  if (spNotesInp) {
    spNotesInp.oninput = () => {
      if (isGameDayReadOnly()) return;
      const spMap = ctx.getGameSetPieces();
      const scen = ctx.getActiveSetPieceScenario();
      if (spMap && spMap[scen]) {
        spMap[scen].notes = spNotesInp.value;
        ctx.markGameDirty(true);
      }
    };
  }
}
