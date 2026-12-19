import type { ClubNotificationKind } from '../../shared/contracts.ts';
import { FORMATIONS } from '../../shared/constants.ts';
import { escapeHtml, getLocalTodayIso, resolveEffectiveSessionCoachName, resolveLoggedInCoachName } from '../../shared/utils/index.ts';
import { createTeamTalkStandardPart } from '../session-builder/templates.ts';
import { createCalendarFeedSyncController } from './calendarFeedSyncModal.ts';
import { createRecurringTrainingController } from './calendarRecurringModal.ts';
import { setSelectedMobileCalendarDateIso } from './calendarView.ts';
import { downloadReadOnlyStaffIcs } from './staffIcsExport.ts';

export interface CalendarDomContext {
  getCurrentUser?: () => Record<string, any> | null;
  getCalendarViewMode: () => string;
  setCalendarViewMode: (mode: string) => void;
  getCalendarCursorDate: () => Date;
  setCalendarCursorDate: (d: Date) => void;
  getUserTeams: () => string[];
  getCalendarVisibleTeams?: () => string[];
  getActiveTeamName: () => string;
  getSavedSessions: () => any[];
  getSavedGames: () => any[];
  getPendingDeleteCalEvent: () => any;
  getSeriesDeleteArmedTimer: () => ReturnType<typeof setTimeout> | null;
  setSeriesDeleteArmedTimer: (t: ReturnType<typeof setTimeout> | null) => void;
  renderCalendar: () => void;
  saveCalendarEventsBatchToTeam: (
    targetTeam: string,
    sessionsToAdd: any[],
    gamesToAdd: any[]
  ) => Promise<{ addedSessions: number; addedGames: number }>;
  saveCalendarEventToTeam: (targetTeam: string, kind: 'session' | 'game', record: any) => Promise<void>;
  closeCalendarAddEventModal: () => void;
  openCalendarAddEventModal?: (isoDate: string, defaultKind?: string) => void;
  closeDeleteCalendarEventModal: () => void;
  resetSeriesDeleteArmState: () => void;
  executeDeleteCalendarEvent: (deleteAllMatching: boolean) => Promise<void>;
  buildStandard5PartTemplate: () => any[];
  persistCurrentTeamState: (opts?: any) => void;
  loadTeamStateFromStorage: (teamName: string) => void;
  loadGameIntoPlanner: (g: any) => void;
  loadSessionIntoBuilder: (s: any, opts?: { startInEditMode?: boolean }) => void;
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
  showToast: (msg: string) => void;
}

export function initCalendarDomHandlers(ctx: CalendarDomContext): void {
  document.querySelectorAll('.cal-view-btn').forEach(btn => {
    (btn as HTMLElement).onclick = function () {
      ctx.setCalendarViewMode((this as HTMLElement).getAttribute('data-cal-view') || 'month');
      ctx.renderCalendar();
    };
  });

  const prevCalBtn = document.getElementById('prevMonthBtn');
  const nextCalBtn = document.getElementById('nextMonthBtn');
  const todayCalBtn = document.getElementById('todayCalendarBtn');
  if (prevCalBtn) {
    prevCalBtn.onclick = () => {
      const d = ctx.getCalendarCursorDate();
      const mode = ctx.getCalendarViewMode();
      if (mode === 'month') d.setMonth(d.getMonth() - 1);
      else if (mode === 'week') d.setDate(d.getDate() - 7);
      else d.setDate(d.getDate() - 1);
      ctx.renderCalendar();
    };
  }
  if (nextCalBtn) {
    nextCalBtn.onclick = () => {
      const d = ctx.getCalendarCursorDate();
      const mode = ctx.getCalendarViewMode();
      if (mode === 'month') d.setMonth(d.getMonth() + 1);
      else if (mode === 'week') d.setDate(d.getDate() + 7);
      else d.setDate(d.getDate() + 1);
      ctx.renderCalendar();
    };
  }
  if (todayCalBtn) {
    todayCalBtn.onclick = () => {
      setSelectedMobileCalendarDateIso(getLocalTodayIso());
      ctx.setCalendarCursorDate(new Date());
      ctx.renderCalendar();
    };
  }

  const openBulkScheduleBtn = document.getElementById('openBulkScheduleModalBtn');
  const exportStaffIcsBtn = document.getElementById('exportStaffIcsBtn');
  if (exportStaffIcsBtn) {
    exportStaffIcsBtn.onclick = () => {
      const count = downloadReadOnlyStaffIcs({
        teamName: ctx.getActiveTeamName(),
        sessions: ctx.getSavedSessions(),
        games: ctx.getSavedGames()
      });
      ctx.showToast(
        count > 0
          ? `Exported ${count} event${count === 1 ? '' : 's'} as a read-only staff .ics calendar file.`
          : 'No scheduled trainings or games to export yet.'
      );
    };
  }
  const openCalendarSyncBtn = document.getElementById('openCalendarSyncModalBtn');
  const calBulkModal = document.getElementById('calendarBulkSyncModal');

  const activateCalBulkTab = (tabKey?: string | null) => {
    if (!calBulkModal) return;
    const resolvedKey = tabKey === 'sync' ? 'sync' : 'recurring';
    calBulkModal.querySelectorAll('.cal-tool-tab-btn').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-cal-tool') === resolvedKey);
    });
    const map: Record<string, string> = {
      recurring: 'calToolPaneRecurring',
      sync: 'calToolPaneSync'
    };
    calBulkModal.querySelectorAll('.cal-tool-pane').forEach(p => p.classList.remove('active'));
    const targetPane = document.getElementById(map[resolvedKey] || 'calToolPaneRecurring');
    if (targetPane) targetPane.classList.add('active');
  };

  const populateBulkSyncTeamSelects = () => {
    const userTeams =
      typeof ctx.getCalendarVisibleTeams === 'function' ? ctx.getCalendarVisibleTeams() : ctx.getUserTeams();
    const activeTeam = ctx.getActiveTeamName();
    const availableTeams = userTeams.length ? userTeams : activeTeam ? [activeTeam] : [];
    const optsHtml = availableTeams.length
      ? availableTeams
          .map(t => '<option value="' + escapeHtml(t) + '"' + (t === activeTeam ? ' selected' : '') + '>' + escapeHtml(t) + '</option>')
          .join('')
      : '<option value="">No Teams Assigned</option>';
    ['recTrainTeamSelect', 'calSyncTeamSelect'].forEach(selId => {
      const sel = document.getElementById(selId);
      if (sel) sel.innerHTML = optsHtml;
    });
  };

  if (calBulkModal) {
    const closeCalBulkModal = () => calBulkModal.classList.remove('open');
    const closeBtn = document.getElementById('closeCalBulkSyncModalBtn');
    const doneBtn = document.getElementById('doneCalBulkSyncModalBtn');
    if (closeBtn) closeBtn.onclick = closeCalBulkModal;
    if (doneBtn) doneBtn.onclick = closeCalBulkModal;
    calBulkModal.onclick = e => {
      if (e.target === calBulkModal) closeCalBulkModal();
    };
    calBulkModal.querySelectorAll('.cal-tool-tab-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => activateCalBulkTab(btn.getAttribute('data-cal-tool'));
    });

    const recurringCtrl = createRecurringTrainingController({
      getActiveTeamName: ctx.getActiveTeamName,
      buildStandard5PartTemplate: ctx.buildStandard5PartTemplate,
      saveCalendarEventsBatchToTeam: ctx.saveCalendarEventsBatchToTeam,
      publishActivityNotification: ctx.publishActivityNotification,
      closeCalBulkModal,
      showToast: ctx.showToast
    });

    const feedSyncCtrl = createCalendarFeedSyncController({
      getActiveTeamName: ctx.getActiveTeamName,
      getSavedSessions: ctx.getSavedSessions,
      getSavedGames: ctx.getSavedGames,
      saveCalendarEventsBatchToTeam: ctx.saveCalendarEventsBatchToTeam,
      closeCalBulkModal,
      showToast: ctx.showToast
    });

    const openCalBulkSyncModal = (initialTab: string) => {
      if (typeof document !== 'undefined' && document.body && document.body.classList.contains('player-readonly-mode')) {
        ctx.showToast('Calendar scheduling is disabled in Player View.');
        return;
      }
      populateBulkSyncTeamSelects();
      const todayStr = getLocalTodayIso();
      const springIso =
        (new Date(todayStr + 'T12:00:00').getMonth() >= 6
          ? new Date(todayStr + 'T12:00:00').getFullYear() + 1
          : new Date(todayStr + 'T12:00:00').getFullYear()) + '-05-31';

      const rStart = document.getElementById('recTrainStartDate') as HTMLInputElement | null;
      const rEnd = document.getElementById('recTrainEndDate') as HTMLInputElement | null;
      if (rStart && !rStart.value) rStart.value = todayStr;
      if (rEnd && !rEnd.value) rEnd.value = springIso;
      recurringCtrl.resetAndRenderPreview();

      const corsBox = document.getElementById('calSyncCorsNotice');
      if (corsBox) corsBox.style.display = 'none';
      feedSyncCtrl.renderSavedCalFeeds();
      feedSyncCtrl.renderCalSyncPreview();

      activateCalBulkTab(initialTab || 'recurring');
      calBulkModal.classList.add('open');
    };

    if (openBulkScheduleBtn) openBulkScheduleBtn.onclick = () => openCalBulkSyncModal('recurring');
    if (openCalendarSyncBtn) openCalendarSyncBtn.onclick = () => openCalBulkSyncModal('sync');
  }

  const quickNewSessionBtn = document.getElementById('openQuickNewSessionBtn');
  if (quickNewSessionBtn) {
    quickNewSessionBtn.onclick = () => {
      if (typeof document !== 'undefined' && document.body?.classList.contains('player-readonly-mode')) return;
      ctx.openCalendarAddEventModal?.(getLocalTodayIso(), 'session');
    };
  }

  const calEvModalEl = document.getElementById('calendarAddEventModal');
  if (calEvModalEl) {
    const closeCalBtn = document.getElementById('closeCalEvModalBtn');
    const cancelCalBtn = document.getElementById('cancelCalEvModalBtn');
    if (closeCalBtn) closeCalBtn.onclick = ctx.closeCalendarAddEventModal;
    if (cancelCalBtn) cancelCalBtn.onclick = ctx.closeCalendarAddEventModal;
    calEvModalEl.onclick = e => {
      if (e.target === calEvModalEl) ctx.closeCalendarAddEventModal();
    };
    calEvModalEl.querySelectorAll('.cal-ev-quick-time-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => {
        const tInp = document.getElementById('calEvTimeInput') as HTMLInputElement | null;
        if (tInp) tInp.value = btn.getAttribute('data-time') || '';
      };
    });

    const handleSaveCalEvent = async (openAfterSave: boolean) => {
      if (typeof document !== 'undefined' && document.body && document.body.classList.contains('player-readonly-mode')) {
        ctx.showToast('Event creation is disabled in Player View.');
        return;
      }
      const kind = calEvModalEl.dataset.eventKind === 'game' ? 'game' : 'session';
      const chosenTeam = ((document.getElementById('calEvTeamSelect') as HTMLSelectElement | null)?.value || ctx.getActiveTeamName() || '').trim();
      if (!chosenTeam) return ctx.showToast('Select or join a team first.');
      const chosenDate = ((document.getElementById('calEvDateInput') as HTMLInputElement | null)?.value || getLocalTodayIso()).trim();
      const chosenTime = ((document.getElementById('calEvTimeInput') as HTMLInputElement | null)?.value || '').trim();
      const rawTitle = ((document.getElementById('calEvTitleInput') as HTMLInputElement | null)?.value || '').trim();
      const chosenLoc = ((document.getElementById('calEvLocationInput') as HTMLInputElement | null)?.value || 'Field 1').trim();
      const u = typeof ctx.getCurrentUser === 'function' ? ctx.getCurrentUser() : null;
      const authorEmail = String((u && u.email) || '').trim().toLowerCase();
      const authorName = String(
        resolveLoggedInCoachName(u) ||
          resolveEffectiveSessionCoachName((document.getElementById('sessionCoachInput') as HTMLInputElement | null)?.value, undefined, u)
      ).trim();

      let newRecord: any = null;
      if (kind === 'game') {
        const formVal = (document.getElementById('gameFormationSelect') as HTMLSelectElement | null)?.value || '4-4-2 Flat';
        const slots = FORMATIONS[formVal] || FORMATIONS['4-4-2 Flat'];
        newRecord = {
          id: 'game_' + Date.now(),
          team: chosenTeam,
          opponent: rawTitle || 'TBD Opponent',
          date: chosenDate,
          time: chosenTime || '10:00 AM',
          location: chosenLoc || 'Field 1',
          createdByName: authorName,
          createdByEmail: authorEmail,
          goalsFor: 0,
          goalsAgainst: 0,
          formation: formVal,
          lineups: {
            1: slots.map((s, i) => ({ id: 'h1_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' })),
            2: slots.map((s, i) => ({ id: 'h2_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' }))
          },
          subLogs: [],
          halftimeTalk: '',
          postGameNotes: '',
          isPlaceholder: true,
          notifiedScheduledAt: Date.now(),
          updatedAt: Date.now(),
          attendanceSnapshot: []
        };
      } else {
        const setupChoice = (document.querySelector('input[name="calEvSessionSetup"]:checked') as HTMLInputElement | null)?.value || 'placeholder';
        const parts = setupChoice === 'template' ? ctx.buildStandard5PartTemplate() : [createTeamTalkStandardPart()];
        newRecord = {
          id: 'sess_' + Date.now(),
          team: chosenTeam,
          title: rawTitle || 'Training Session',
          date: chosenDate,
          time: chosenTime,
          coach: resolveEffectiveSessionCoachName((document.getElementById('sessionCoachInput') as HTMLInputElement | null)?.value, authorName, u),
          createdByName: authorName,
          createdByEmail: authorEmail,
          sessionCoachingPoints: '',
          parts,
          isPlaceholder: setupChoice !== 'template',
          notifiedPostedAt: setupChoice === 'template' ? Date.now() : 0,
          updatedAt: Date.now(),
          attendanceSnapshot: []
        };
      }

      await ctx.saveCalendarEventToTeam(chosenTeam, kind, newRecord);
      if (typeof ctx.publishActivityNotification === 'function') {
        if (kind === 'game') {
          ctx.publishActivityNotification({
            kind: 'game_scheduled',
            teamName: chosenTeam,
            entityId: newRecord.id,
            entityType: 'game',
            title: 'Game vs ' + newRecord.opponent,
            eventDate: chosenDate,
            eventTime: newRecord.time,
            location: newRecord.location
          });
        } else {
          ctx.publishActivityNotification({
            kind: newRecord.isPlaceholder ? 'training_scheduled' : 'session_plan_posted',
            teamName: chosenTeam,
            entityId: newRecord.id,
            entityType: 'session',
            title: newRecord.title,
            eventDate: chosenDate,
            eventTime: chosenTime
          });
        }
      }
      ctx.closeCalendarAddEventModal();

      if (openAfterSave) {
        if (chosenTeam !== ctx.getActiveTeamName()) {
          ctx.persistCurrentTeamState();
          ctx.loadTeamStateFromStorage(chosenTeam);
        }
        if (kind === 'game') {
          const targetG = ctx.getSavedGames().find(g => g.id === newRecord.id) || newRecord;
          ctx.loadGameIntoPlanner(targetG);
        } else {
          const targetS = ctx.getSavedSessions().find(s => s.id === newRecord.id) || newRecord;
          ctx.loadSessionIntoBuilder(targetS, { startInEditMode: true });
        }
        ctx.showToast('Saved & opened ' + (kind === 'game' ? 'Game Day' : 'Session Builder') + '!');
      } else {
        ctx.showToast(
          'Scheduled ' +
            (kind === 'game' ? 'Game' : 'Session') +
            ' for ' +
            chosenTeam +
            ' on ' +
            chosenDate +
            (chosenTime ? ' at ' + chosenTime : '') +
            '.'
        );
      }
    };

    const saveOnlyBtn = document.getElementById('calEvSaveOnlyBtn');
    const saveOpenBtn = document.getElementById('calEvSaveAndOpenBtn');
    if (saveOnlyBtn) saveOnlyBtn.onclick = () => handleSaveCalEvent(false);
    if (saveOpenBtn) saveOpenBtn.onclick = () => handleSaveCalEvent(true);
  }

  const delCalModalEl = document.getElementById('deleteCalendarEventModal');
  if (delCalModalEl) {
    const closeDelBtn = document.getElementById('closeDelCalEvModalBtn');
    const cancelDelBtn = document.getElementById('cancelDelCalEvBtn');
    const singleDelBtn = document.getElementById('confirmDeleteSingleCalEvBtn');
    const seriesDelBtn = document.getElementById('confirmDeleteSeriesCalEvBtn');
    if (closeDelBtn) closeDelBtn.onclick = ctx.closeDeleteCalendarEventModal;
    if (cancelDelBtn) cancelDelBtn.onclick = ctx.closeDeleteCalendarEventModal;
    delCalModalEl.onclick = e => {
      if (e.target === delCalModalEl) ctx.closeDeleteCalendarEventModal();
    };
    if (singleDelBtn) singleDelBtn.onclick = () => ctx.executeDeleteCalendarEvent(false);
    if (seriesDelBtn) {
      seriesDelBtn.onclick = () => {
        const pending = ctx.getPendingDeleteCalEvent();
        if (!pending) return;
        if (!pending.seriesArmed) {
          pending.seriesArmed = true;
          seriesDelBtn.classList.add('cal-delete-series-armed');
          seriesDelBtn.textContent = 'Click Again to Confirm Delete All ' + (pending.matchingCount || '');
          const prevTimer = ctx.getSeriesDeleteArmedTimer();
          if (prevTimer) clearTimeout(prevTimer);
          ctx.setSeriesDeleteArmedTimer(setTimeout(() => ctx.resetSeriesDeleteArmState(), 4000));
          return;
        }
        ctx.executeDeleteCalendarEvent(true);
      };
    }
  }
}
