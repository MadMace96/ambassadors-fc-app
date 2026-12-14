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
  showToast: (msg: string) => void;
}

export function initWorkloadSummaryModal(ctx: WorkloadModalContext): {
  closeLoadModal: () => void;
} {
  const loadModal = document.getElementById('loadSummaryModal');
  const loadRangeSel = document.getElementById('loadSummaryRangeSelect') as HTMLSelectElement | null;
  const closeLoadBtn = document.getElementById('closeLoadSummaryModalBtn');
  const doneLoadBtn = document.getElementById('doneLoadSummaryModalBtn');
  mountRichTextTextarea('loadSummaryCarryoverNotesInput', { minHeight: 68, compact: true });
  let latestWorkloadReport: any = null;

  const rosterSummaryBtn = document.getElementById('openRosterLoadSummaryBtn');
  const syncSummaryTriggerState = (isOpen: boolean) => {
    if (!rosterSummaryBtn) return;
    rosterSummaryBtn.classList.toggle('active', isOpen);
    rosterSummaryBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  };

  const closeLoadModal = () => {
    if (loadModal) loadModal.classList.remove('open');
    syncSummaryTriggerState(false);
  };
  const renderLoadSummaryModal = () => {
    const rangeVal = (loadRangeSel && loadRangeSel.value) || '30';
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

  const isNotesReadOnly = () => {
    const role = ctx.getCurrentUserRole ? ctx.getCurrentUserRole() : '';
    return role === 'Player' || role === 'Team Manager';
  };

  const openLoadSummaryModal = () => {
    if (!loadModal) return;
    closeAllStickyUpMenus();
    closeTransientOverlayModals();
    const readOnlyNotes = isNotesReadOnly();
    const notesLabel = loadModal.querySelector('label[for="loadSummaryCarryoverNotesInput"]') as HTMLElement | null;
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
    const titleEl = document.getElementById('loadSummaryModalTitle');
    if (titleEl) titleEl.textContent = (ctx.getActiveTeamName() || 'Team') + ' — Attendance Summary';
    renderLoadSummaryModal();
    loadModal.classList.add('open');
    syncSummaryTriggerState(true);
  };

  if (rosterSummaryBtn) {
    rosterSummaryBtn.setAttribute('aria-expanded', 'false');
    rosterSummaryBtn.onclick = () => {
      if (loadModal?.classList.contains('open')) closeLoadModal();
      else openLoadSummaryModal();
    };
  }
  if (loadRangeSel) loadRangeSel.onchange = renderLoadSummaryModal;
  if (closeLoadBtn) closeLoadBtn.onclick = closeLoadModal;
  if (doneLoadBtn) doneLoadBtn.onclick = closeLoadModal;
  if (loadModal) loadModal.addEventListener('click', (e) => { if (e.target === loadModal) closeLoadModal(); });

  const exportCsvBtn = document.getElementById('exportLoadSummaryCsvBtn');
  if (exportCsvBtn) {
    exportCsvBtn.onclick = () => {
      if (!latestWorkloadReport) return;
      const csvContent = buildWorkloadReportCsv(latestWorkloadReport);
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
