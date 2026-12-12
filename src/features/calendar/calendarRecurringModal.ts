import {
  addDaysIso,
  computeCommonHolidaysInRange,
  escapeHtml,
  expandSkipDatesSet,
  getLocalTodayIso,
  resolveEffectiveSessionCoachName
} from '../../shared/utils/index.ts';
import { createTeamTalkStandardPart } from '../session-builder/templates.ts';

import type { ClubNotificationKind } from '../../shared/contracts.ts';

export interface RecurringModalDeps {
  getActiveTeamName: () => string;
  buildStandard5PartTemplate: () => any[];
  saveCalendarEventsBatchToTeam: (
    targetTeam: string,
    sessionsToAdd: any[],
    gamesToAdd: any[]
  ) => Promise<{ addedSessions: number; addedGames: number }>;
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
  closeCalBulkModal: () => void;
  showToast: (msg: string) => void;
}

export function createRecurringTrainingController(deps: RecurringModalDeps) {
  let recTrainManuallyExcludedDates = new Set<string>();

  const getRecurringTrainingDates = (): string[] => {
    const startIso = (document.getElementById('recTrainStartDate') as HTMLInputElement | null)?.value || '';
    const endIso = (document.getElementById('recTrainEndDate') as HTMLInputElement | null)?.value || '';
    const checkedDays = new Set(
      Array.from(document.querySelectorAll('#recTrainDaysWrap input[type="checkbox"]:checked')).map(cb =>
        parseInt((cb as HTMLInputElement).value, 10)
      )
    );
    if (!startIso || !endIso || endIso < startIso || checkedDays.size === 0) return [];
    const skipSet = expandSkipDatesSet((document.getElementById('recTrainSkipDatesInput') as HTMLInputElement | null)?.value || '');
    const dates: string[] = [];
    let cursor = startIso;
    let guard = 0;
    while (cursor <= endIso && guard < 365) {
      const d = new Date(cursor + 'T12:00:00');
      if (checkedDays.has(d.getDay()) && !skipSet.has(cursor) && !recTrainManuallyExcludedDates.has(cursor)) {
        dates.push(cursor);
      }
      cursor = addDaysIso(cursor, 1);
      guard++;
    }
    return dates;
  };

  const renderRecurringTrainingPreview = () => {
    const summaryEl = document.getElementById('recTrainPreviewSummary');
    const chipsEl = document.getElementById('recTrainPreviewChips');
    if (!summaryEl || !chipsEl) return;
    const dates = getRecurringTrainingDates();
    summaryEl.textContent = dates.length + ' training session' + (dates.length === 1 ? '' : 's') + ' ready to add';
    if (dates.length === 0) {
      chipsEl.innerHTML = '<span style="font-size:0.75rem;color:#64748b;">Select weekday(s) and date range above to preview training dates.</span>';
      return;
    }
    chipsEl.innerHTML = dates
      .map(
        d =>
          '<span class="badge badge-navy" style="display:inline-flex;align-items:center;gap:4px;padding:3px 7px;">' +
            escapeHtml(d) +
            '<button type="button" class="rec-remove-preview-date-btn" data-iso="' + escapeHtml(d) + '" style="background:none;border:none;color:#ffffff;font-weight:900;cursor:pointer;padding:0 2px;line-height:1;">&times;</button>' +
          '</span>'
      )
      .join('');
    chipsEl.querySelectorAll('.rec-remove-preview-date-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => {
        recTrainManuallyExcludedDates.add(btn.getAttribute('data-iso') || '');
        renderRecurringTrainingPreview();
      };
    });
  };

  ['recTrainStartDate', 'recTrainEndDate', 'recTrainSkipDatesInput'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', renderRecurringTrainingPreview);
  });
  document.querySelectorAll('#recTrainDaysWrap input[type="checkbox"]').forEach(cb => {
    (cb as HTMLInputElement).onchange = renderRecurringTrainingPreview;
  });

  const addSkipBtn = document.getElementById('recTrainAddSkipDateBtn');
  if (addSkipBtn) {
    addSkipBtn.onclick = () => {
      const pick = (document.getElementById('recTrainSkipDatePicker') as HTMLInputElement | null)?.value;
      const inp = document.getElementById('recTrainSkipDatesInput') as HTMLInputElement | null;
      if (!pick || !inp) return deps.showToast('Pick a date to skip first.');
      const cur = inp.value.trim();
      if (!cur.includes(pick)) inp.value = cur ? cur + ', ' + pick : pick;
      renderRecurringTrainingPreview();
    };
  }

  const presetHolidaysBtn = document.getElementById('recTrainPresetHolidaysBtn');
  if (presetHolidaysBtn) {
    presetHolidaysBtn.onclick = () => {
      const startIso = (document.getElementById('recTrainStartDate') as HTMLInputElement | null)?.value || getLocalTodayIso();
      const endIso = (document.getElementById('recTrainEndDate') as HTMLInputElement | null)?.value || addDaysIso(startIso, 180);
      const holidays = computeCommonHolidaysInRange(startIso, endIso);
      const inp = document.getElementById('recTrainSkipDatesInput') as HTMLInputElement | null;
      if (!inp) return;
      const existing = inp.value.trim();
      const toAdd = holidays.filter(h => !existing.includes(h));
      if (toAdd.length) inp.value = existing ? existing + ', ' + toAdd.join(', ') : toAdd.join(', ');
      renderRecurringTrainingPreview();
      deps.showToast('Added common US holiday & winter break blackout dates.');
    };
  }

  const recSubmitBtn = document.getElementById('recTrainSubmitBtn');
  if (recSubmitBtn) {
    recSubmitBtn.onclick = async () => {
      const targetTeam = ((document.getElementById('recTrainTeamSelect') as HTMLSelectElement | null)?.value || deps.getActiveTeamName() || '').trim();
      if (!targetTeam) return deps.showToast('Select or join a team first.');
      const dates = getRecurringTrainingDates();
      if (dates.length === 0) return deps.showToast('No training dates selected.');
      const title = ((document.getElementById('recTrainTitleInput') as HTMLInputElement | null)?.value || 'Team Training').trim();
      const timeVal = ((document.getElementById('recTrainTimeInput') as HTMLInputElement | null)?.value || '').trim();
      const setupChoice = (document.getElementById('recTrainSetupSelect') as HTMLSelectElement | null)?.value || 'placeholder';
      const coachName = resolveEffectiveSessionCoachName((document.getElementById('sessionCoachInput') as HTMLInputElement | null)?.value);
      const tsBase = Date.now();
      const sessionsToAdd = dates.map((d, i) => ({
        id: 'sess_' + tsBase + '_' + i,
        team: targetTeam,
        title,
        date: d,
        time: timeVal,
        coach: coachName,
        sessionCoachingPoints: '',
        parts: setupChoice === 'template' ? deps.buildStandard5PartTemplate() : [createTeamTalkStandardPart()],
        isPlaceholder: setupChoice !== 'template',
        updatedAt: tsBase,
        attendanceSnapshot: []
      }));
      const counts = await deps.saveCalendarEventsBatchToTeam(targetTeam, sessionsToAdd, []);
      if (counts.addedSessions > 0 && typeof deps.publishActivityNotification === 'function') {
        deps.publishActivityNotification({
          kind: setupChoice === 'template' ? 'session_plan_posted' : 'training_scheduled',
          teamName: targetTeam,
          entityId: sessionsToAdd[0].id,
          entityType: 'session',
          title: counts.addedSessions + '× ' + title,
          eventDate: dates[0],
          eventTime: timeVal
        });
      }
      deps.closeCalBulkModal();
      deps.showToast('Added ' + counts.addedSessions + ' recurring training session' + (counts.addedSessions === 1 ? '' : 's') + ' for ' + targetTeam + '!');
    };
  }

  return {
    resetAndRenderPreview: () => {
      recTrainManuallyExcludedDates = new Set();
      renderRecurringTrainingPreview();
    }
  };
}
