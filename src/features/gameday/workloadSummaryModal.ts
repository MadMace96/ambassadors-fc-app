import { getTeamDocSlug } from '../../core/snapshotMerge.ts';
import { getLocalTodayIso } from '../../shared/utils/index.ts';
import { mountRichTextTextarea, richTextToPlainText, sanitizeRichTextHtml } from '../session-builder/bulletEditor.ts';
import { closeAllStickyUpMenus } from '../session-builder/stickyBarPopovers.ts';
import { closeTransientOverlayModals } from '../session-builder/topBarContextUi.ts';
import { ensureStandardTeamTalkPart, isTeamTalkPart } from '../session-builder/templates.ts';
import {
  buildWorkloadReportCsv,
  computeTeamWorkloadSummary,
  renderWorkloadSummaryModalDom
} from './workloadReport.ts';

export interface WorkloadModalContext {
  getActiveTeamName: () => string;
  getCurrentUser: () => any;
  getCurrentUserRole?: () => string;
  getSavedSessions: () => any[];
  getSavedGames: () => any[];
  getRosterPlayers: () => any[];
  getClubEngagement?: () => any;
  getCurrentSessionParts: () => any[];
  setCurrentSessionParts: (parts: any[]) => void;
  appendCoachingLineToPart: (partIdx: number, lineText: string) => void;
  persistCurrentTeamState: (opts?: any) => void;
  switchTab: (tabKey: string) => void;
  updateStickyActionBar?: () => void;
  showToast: (msg: string) => void;
}

export function initWorkloadSummaryModal(ctx: WorkloadModalContext): {
  closeLoadModal: () => void;
  renderLoadSummaryReport: () => void;
} {
  const loadModal = document.getElementById('loadSummaryModal');
  const loadRangeSel = document.getElementById('loadSummaryRangeSelect') as HTMLSelectElement | null;
  const attRangeSel = document.getElementById('rosterAttendanceRangeSelect') as HTMLSelectElement | null;
  const closeLoadBtn = document.getElementById('closeLoadSummaryModalBtn');
  const doneLoadBtn = document.getElementById('doneLoadSummaryModalBtn');
  mountRichTextTextarea('loadSummaryCarryoverNotesInput', { minHeight: 68, compact: true });
  let latestWorkloadReport: any = null;

  const summaryTriggerBtns = [
    document.getElementById('openRosterLoadSummaryBtn'),
    document.getElementById('rosterActionsLoadSummaryBtn')
  ].filter((el): el is HTMLElement => Boolean(el));

  const syncSummaryTriggerState = (isOpen: boolean) => {
    summaryTriggerBtns.forEach(btn => {
      btn.classList.toggle('active', isOpen);
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
  };

  const isNotesReadOnly = () => {
    const role = ctx.getCurrentUserRole ? ctx.getCurrentUserRole() : '';
    return role === 'Player' || role === 'Team Manager';
  };

  const applyNotesReadOnlyState = () => {
    const readOnlyNotes = isNotesReadOnly();
    const notesBox = document.getElementById('rosterPaneSummary') || loadModal;
    const notesLabel = notesBox?.querySelector('label[for="loadSummaryCarryoverNotesInput"]') as HTMLElement | null;
    const notesInp = document.getElementById('loadSummaryCarryoverNotesInput') as HTMLTextAreaElement | null;
    const notesHost =
      notesInp && notesInp.nextElementSibling && notesInp.nextElementSibling.classList.contains('rich-textarea-host')
        ? (notesInp.nextElementSibling as HTMLElement)
        : null;
    mountRichTextTextarea(notesInp, { minHeight: 68, compact: true, readOnly: readOnlyNotes });
    if (notesLabel) notesLabel.style.display = readOnlyNotes ? 'none' : '';
    if (notesHost) notesHost.style.display = readOnlyNotes ? 'none' : '';
    const focusBtn = document.getElementById('pushLoadToSessionFocusBtn');
    const idpBtn = document.getElementById('pushLoadToPlayerIdpsBtn');
    if (focusBtn) focusBtn.style.display = readOnlyNotes ? 'none' : '';
    if (idpBtn) idpBtn.style.display = readOnlyNotes ? 'none' : '';
  };

  const renderLoadSummaryReport = () => {
    const teamLabel = ctx.getActiveTeamName() || 'Team';
    const titleEl = document.getElementById('loadSummaryModalTitle');
    const attTitleEl = document.getElementById('rosterAttendanceTitle');
    if (titleEl) titleEl.textContent = teamLabel + ' — Stats & Summary';
    if (attTitleEl) attTitleEl.textContent = teamLabel + ' — Attendance';
    applyNotesReadOnlyState();

    const rangeVal = (loadRangeSel && loadRangeSel.value) || (attRangeSel && attRangeSel.value) || '30';
    if (loadRangeSel && loadRangeSel.value !== rangeVal) loadRangeSel.value = rangeVal;
    if (attRangeSel && attRangeSel.value !== rangeVal) attRangeSel.value = rangeVal;

    const report = computeTeamWorkloadSummary({
      rangeDaysOrAll: rangeVal,
      savedSessions: ctx.getSavedSessions(),
      savedGames: ctx.getSavedGames(),
      rosterPlayers: ctx.getRosterPlayers(),
      clubEngagement: ctx.getClubEngagement ? ctx.getClubEngagement() : undefined,
      teamName: ctx.getActiveTeamName()
    });
    latestWorkloadReport = report;
    renderWorkloadSummaryModalDom(report);
  };

  const closeLoadModal = () => {
    const wasOpen = Boolean(loadModal && (loadModal.classList.contains('open') || loadModal.classList.contains('active')));
    if (loadModal) loadModal.classList.remove('active', 'open');
    syncSummaryTriggerState(false);
    if (wasOpen && !document.querySelector('.workspace-section.active')) {
      ctx.switchTab(isNotesReadOnly() ? 'calendar' : 'roster');
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    } else {
      ctx.updateStickyActionBar?.();
    }
  };

  const openLoadSummaryModal = () => {
    if (!loadModal) return;
    closeAllStickyUpMenus();
    closeTransientOverlayModals();
    renderLoadSummaryReport();
    document.querySelectorAll('.workspace-section').forEach(sec => {
      sec.classList.remove('active');
      if (sec.id === 'playerAttendanceModal') sec.classList.remove('open');
    });
    loadModal.classList.add('active', 'open');
    syncSummaryTriggerState(true);
    ctx.updateStickyActionBar?.();
    const resetTopScroll = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    resetTopScroll();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(resetTopScroll);
  };

  summaryTriggerBtns.forEach(btn => {
    btn.setAttribute('aria-expanded', 'false');
    btn.onclick = () => {
      if (loadModal?.classList.contains('open')) closeLoadModal();
      else openLoadSummaryModal();
    };
  });

  if (loadRangeSel) {
    loadRangeSel.onchange = () => {
      if (attRangeSel) attRangeSel.value = loadRangeSel.value;
      renderLoadSummaryReport();
    };
  }
  if (attRangeSel) {
    attRangeSel.onchange = () => {
      if (loadRangeSel) loadRangeSel.value = attRangeSel.value;
      renderLoadSummaryReport();
    };
  }
  if (closeLoadBtn) closeLoadBtn.onclick = closeLoadModal;
  if (doneLoadBtn) doneLoadBtn.onclick = closeLoadModal;

  const exportCsvBtn = document.getElementById('exportLoadSummaryCsvBtn');
  if (exportCsvBtn) {
    exportCsvBtn.onclick = () => {
      if (!latestWorkloadReport) renderLoadSummaryReport();
      if (!latestWorkloadReport) return;
      const csvContent = buildWorkloadReportCsv(latestWorkloadReport);
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (getTeamDocSlug(ctx.getActiveTeamName() || 'team') || 'team') + '-stats-summary.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      ctx.showToast('Exported CSV stats & summary!');
    };
  }

  const pushFocusBtn = document.getElementById('pushLoadToSessionFocusBtn');
  if (pushFocusBtn) {
    pushFocusBtn.onclick = () => {
      if (isNotesReadOnly()) return;
      const rawNote = (document.getElementById('loadSummaryCarryoverNotesInput') as HTMLTextAreaElement | null)?.value || '';
      const noteText = richTextToPlainText(rawNote).replace(/\s+/g, ' ').trim();
      if (!noteText) return ctx.showToast('Enter a carryover attendance/focus note first.');
      const nextParts = ensureStandardTeamTalkPart(ctx.getCurrentSessionParts(), '');
      ctx.setCurrentSessionParts(nextParts);
      const ttIdx = nextParts.findIndex(isTeamTalkPart);
      if (ttIdx >= 0) {
        ctx.appendCoachingLineToPart(ttIdx, '• [Stats & Summary] ' + noteText);
      }
      closeLoadModal();
      ctx.switchTab('builder');
      ctx.showToast('Added carryover focus to Session Builder Team Talk!');
    };
  }

  const pushIdpBtn = document.getElementById('pushLoadToPlayerIdpsBtn');
  if (pushIdpBtn) {
    pushIdpBtn.onclick = () => {
      if (isNotesReadOnly()) return;
      const rawNote = (document.getElementById('loadSummaryCarryoverNotesInput') as HTMLTextAreaElement | null)?.value || '';
      const plainText = richTextToPlainText(rawNote).trim();
      if (!plainText) return ctx.showToast('Enter a stats & summary note first.');
      const cleanHtml = sanitizeRichTextHtml(rawNote);
      const curUser = ctx.getCurrentUser();
      const author = (curUser && (curUser.displayName || curUser.email)) || 'Coach';
      const today = getLocalTodayIso();
      let updated = 0;
      ctx.getRosterPlayers().forEach(p => {
        if (!p) return;
        if (!Array.isArray(p.feedbackLog)) p.feedbackLog = [];
        p.feedbackLog.unshift({
          id: 'fb_load_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          date: today,
          author,
          category: 'Training Note',
          note: cleanHtml ? '<p><b>[Stats & Summary]</b></p>' + cleanHtml : '[Stats & Summary] ' + plainText
        });
        updated++;
      });
      ctx.persistCurrentTeamState();
      ctx.showToast('Posted note to ' + updated + ' players\u2019 Coaching Feedback.');
    };
  }

  return {
    closeLoadModal,
    renderLoadSummaryReport
  };
}
