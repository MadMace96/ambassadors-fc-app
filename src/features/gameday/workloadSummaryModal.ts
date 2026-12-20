import { getTeamDocSlug } from '../../core/snapshotMerge.ts';
import { getLocalTodayIso } from '../../shared/utils/index.ts';
import { mountRichTextTextarea, richTextToPlainText, sanitizeRichTextHtml } from '../session-builder/bulletEditor.ts';
import { closeAllStickyUpMenus } from '../session-builder/stickyBarPopovers.ts';
import { closeTransientOverlayModals } from '../session-builder/topBarContextUi.ts';
import { ensureStandardTeamTalkPart, isTeamTalkPart } from '../session-builder/templates.ts';
import {
  initRosterSubTabs,
  setActiveRosterPane,
  setRosterSubTabCallbacks
} from '../roster/rosterSubTabs.ts';
import {
  buildWorkloadReportCsv,
  computeTeamWorkloadSummary,
  renderWorkloadSummaryModalDom
} from './workloadReport.ts';
import { isCoachOnlyRole } from './seasonPlayingTimeTracker.ts';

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
  onOpenPlayerProfile?: (playerIdx: number) => void;
  showToast: (msg: string) => void;
}

export function initWorkloadSummaryModal(ctx: WorkloadModalContext): {
  closeLoadModal: () => void;
} {
  const loadModal = document.getElementById('loadSummaryModal');
  const loadRangeSel = document.getElementById('loadSummaryRangeSelect') as HTMLSelectElement | null;
  const attRangeSel = document.getElementById('rosterAttendanceRangeSelect') as HTMLSelectElement | null;
  const closeLoadBtn = document.getElementById('closeLoadSummaryModalBtn');
  const doneLoadBtn = document.getElementById('doneLoadSummaryModalBtn');
  mountRichTextTextarea('loadSummaryCarryoverNotesInput', { minHeight: 68, compact: true });
  let latestWorkloadReport: any = null;

  const isNotesReadOnly = () => {
    const role = ctx.getCurrentUserRole ? ctx.getCurrentUserRole() : '';
    return role === 'Player' || role === 'Team Manager';
  };

  const syncSummaryTitlesAndPermissions = () => {
    const readOnlyNotes = isNotesReadOnly();
    const notesBox = document.querySelector('#rosterPaneSummary .attendance-carryover-box') as HTMLElement | null;
    const notesLabel = (notesBox || document).querySelector('label[for="loadSummaryCarryoverNotesInput"]') as HTMLElement | null;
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
    const teamLabel = ctx.getActiveTeamName() || 'Team';
    const titleEl = document.getElementById('loadSummaryModalTitle');
    if (titleEl) titleEl.textContent = teamLabel + ' — Summary';
    const attTitleEl = document.getElementById('rosterAttendanceTitle');
    if (attTitleEl) attTitleEl.textContent = teamLabel + ' — Attendance';
  };

  const renderLoadSummaryModal = () => {
    const rangeVal = (loadRangeSel && loadRangeSel.value) || '30';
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
    const role = ctx.getCurrentUserRole ? ctx.getCurrentUserRole() : '';
    renderWorkloadSummaryModalDom(report, { showCoachPositionSplits: isCoachOnlyRole(role) });
  };

  const refreshReportView = () => {
    syncSummaryTitlesAndPermissions();
    renderLoadSummaryModal();
  };

  const closeLoadModal = () => {
    if (loadModal) loadModal.classList.remove('active', 'open');
    setActiveRosterPane('roster', { animate: false, scrollTop: false });
    ctx.updateStickyActionBar?.();
  };

  const openLoadSummaryModal = () => {
    closeAllStickyUpMenus();
    closeTransientOverlayModals();
    ctx.switchTab('roster');
    setActiveRosterPane('summary', { direction: 'next', animate: true, scrollTop: true });
    ctx.updateStickyActionBar?.();
  };

  setRosterSubTabCallbacks({
    onEnterReportPane: () => refreshReportView(),
    onRefreshReport: () => refreshReportView()
  });
  initRosterSubTabs();

  const summaryTriggerBtns = [
    document.getElementById('openRosterLoadSummaryBtn'),
    document.getElementById('rosterActionsLoadSummaryBtn')
  ].filter((el): el is HTMLElement => Boolean(el));
  summaryTriggerBtns.forEach(btn => {
    btn.setAttribute('aria-expanded', 'false');
    btn.onclick = () => openLoadSummaryModal();
  });
  if (loadRangeSel) {
    loadRangeSel.onchange = () => {
      if (attRangeSel) attRangeSel.value = loadRangeSel.value;
      renderLoadSummaryModal();
    };
  }
  if (attRangeSel) {
    attRangeSel.onchange = () => {
      if (loadRangeSel) loadRangeSel.value = attRangeSel.value;
      renderLoadSummaryModal();
    };
  }
  if (closeLoadBtn) closeLoadBtn.onclick = closeLoadModal;
  if (doneLoadBtn) doneLoadBtn.onclick = closeLoadModal;

  const loadTableBox = document.getElementById('loadSummaryTableContainer');
  if (loadTableBox) {
    const openRowProfile = (target: EventTarget | null) => {
      const row = (target as HTMLElement | null)?.closest<HTMLElement>('tr[data-player-idx]');
      if (!row || !ctx.onOpenPlayerProfile) return;
      const idx = parseInt(row.getAttribute('data-player-idx') || '-1', 10);
      if (idx >= 0) ctx.onOpenPlayerProfile(idx);
    };
    loadTableBox.addEventListener('click', e => openRowProfile(e.target));
    loadTableBox.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        const row = (e.target as HTMLElement | null)?.closest<HTMLElement>('tr[data-player-idx]');
        if (!row) return;
        e.preventDefault();
        openRowProfile(row);
      }
    });
  }

  const exportCsvBtn = document.getElementById('exportLoadSummaryCsvBtn');
  if (exportCsvBtn) {
    exportCsvBtn.onclick = () => {
      if (!latestWorkloadReport) return;
      const role = ctx.getCurrentUserRole ? ctx.getCurrentUserRole() : '';
      const csvContent = buildWorkloadReportCsv(latestWorkloadReport, { includeCoachPositions: isCoachOnlyRole(role) });
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (getTeamDocSlug(ctx.getActiveTeamName() || 'team') || 'team') + '-attendance-summary.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      ctx.showToast('Exported CSV attendance summary!');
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
        ctx.appendCoachingLineToPart(ttIdx, '• [Attendance Carryover] ' + noteText);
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
      if (!plainText) return ctx.showToast('Enter an attendance summary note first.');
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
          note: cleanHtml ? '<p><b>[Attendance Summary]</b></p>' + cleanHtml : '[Attendance Summary] ' + plainText
        });
        updated++;
      });
      ctx.persistCurrentTeamState();
      ctx.showToast('Logged attendance summary note onto ' + updated + ' player IDPs!');
    };
  }

  return {
    closeLoadModal
  };
}
