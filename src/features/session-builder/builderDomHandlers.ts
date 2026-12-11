import type { ClubNotificationKind } from '../../shared/contracts.ts';
import {
  getLocalTodayIso,
  normalizePlayerAttendanceModel,
  parseSingleRosterEntry
} from '../../shared/utils/index.ts';
import { createDebouncedScheduler } from '../../core/perf.ts';
import { bindAiSynthModalHandlers } from './aiSynthesis.ts';
import { createTeamTalkStandardPart, isTeamTalkPart } from './templates.ts';

import {
  DEFAULT_MOVABLE_PHASE_KEYS,
  type MovableBuilderPhaseKey
} from './partsEditor.ts';
import { addSessionPartToBuilderTask } from './sessionPartActions.ts';

export interface BuilderDomContext {
  getActiveTeamName: () => string;
  getCurrentUser?: () => Record<string, any> | null;
  getSessionReturnTab?: () => string;
  setActiveBuilderPhaseTab?: (tab: string) => void;
  getHiddenBuilderPhases?: () => MovableBuilderPhaseKey[];
  setHiddenBuilderPhases?: (phases: MovableBuilderPhaseKey[]) => void;
  getBuilderTabOrder?: () => string[];
  setBuilderTabOrder?: (order: string[]) => void;
  getCurrentEditingSessionId: () => string | null;
  setCurrentEditingSessionId: (id: string | null) => void;
  setLoadedEditingSessionUpdatedAt: (ts: number) => void;
  setIsSessionReadOnlyView: (ro: boolean) => void;
  setScrimmageEditUnlocked?: (unlocked: boolean) => void;
  setSessionEditBannerDismissed: (d: boolean) => void;
  getPendingCloudConflictSession: () => any;
  getCurrentSessionParts: () => any[];
  setCurrentSessionParts: (parts: any[]) => void;
  getSavedSessions: () => any[];
  getRosterPlayers: () => any[];
  getDrillLibrary: () => any[];
  markSessionDirty: (dirty: boolean) => void;
  hideSessionCloudConflictBanner: () => void;
  updateEditingSessionUI: () => void;
  updateStickyActionBar: () => void;
  loadSessionIntoBuilder: (s: any) => void;
  duplicateSessionObject: (s: any) => void;
  recordEventAttendanceSnapshot: (meta: any) => void;
  persistCurrentTeamState: (opts?: any) => void;
  renderSessionParts: () => void;
  renderCalendar: () => void;
  renderRoster: () => void;
  buildStandard5PartTemplate: () => any[];
  buildDefaultScrimmageSlots: (formationName: string, sideKey: string, assignedNames: string[], part: any) => any[];
  getScrimmagePoolPlayers: (part: any) => any[];
  openDeleteCalendarEventModal: (kind: 'session' | 'game', id: string) => void;
  openInBuilderDrillDrawer?: (opts?: { targetPartIdx?: number; presetCategory?: string }) => void;
  closeInBuilderDrillDrawer: () => void;
  renderInBuilderDrillDrawerList: () => void;
  closeInBuilderVideoPickerModal: () => void;
  renderInBuilderVideoPickerList: () => void;
  getDocThemeForMonth: (monthKey: string) => any;
  computeSquadRubricGaps: () => { gapLabels: string[]; [k: string]: any };
  switchTab: (tabKey: string) => void;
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

export function initBuilderDomHandlers(ctx: BuilderDomContext): {
  closeTrialModal: () => void;
  closeAiSynthModal: () => void;
} {
  const stickyMenuWrap = document.getElementById('stickyBuilderMenuWrap');
  const stickyMenuBtn = document.getElementById('stickyBuilderMenuBtn');
  const stickyMenuPopover = document.getElementById('stickyBuilderMenuPopover');
  const closeStickyMenu = () => {
    stickyMenuPopover?.classList.remove('open');
    stickyMenuBtn?.setAttribute('aria-expanded', 'false');
  };
  if (stickyMenuBtn && stickyMenuPopover) {
    stickyMenuBtn.onclick = (e) => {
      e.stopPropagation();
      const willOpen = !stickyMenuPopover.classList.contains('open');
      stickyMenuPopover.classList.toggle('open', willOpen);
      stickyMenuBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    };
    stickyMenuPopover.addEventListener('click', closeStickyMenu);
    document.addEventListener('click', (e) => { if (stickyMenuWrap && !stickyMenuWrap.contains(e.target as Node)) closeStickyMenu(); });
  }
  ['sessionTitleInput', 'sessionDateInput', 'sessionTimeInput', 'sessionCoachInput'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => ctx.markSessionDirty(true));
  });

  const dismissEditBannerBtn = document.getElementById('dismissEditBannerBtn');
  if (dismissEditBannerBtn) {
    dismissEditBannerBtn.onclick = () => {
      ctx.setSessionEditBannerDismissed(true);
      ctx.updateEditingSessionUI();
    };
  }

  const loadLatestCloudBtn = document.getElementById('loadLatestCloudSessionBtn');
  if (loadLatestCloudBtn) {
    loadLatestCloudBtn.onclick = () => {
      const pending = ctx.getPendingCloudConflictSession();
      if (!pending) {
        ctx.hideSessionCloudConflictBanner();
        return;
      }
      if (pending._deletedInCloud) {
        ctx.setCurrentEditingSessionId(null);
        ctx.setLoadedEditingSessionUpdatedAt(0);
        ctx.setIsSessionReadOnlyView(false);
        ctx.setScrimmageEditUnlocked?.(false);
        ctx.hideSessionCloudConflictBanner();
        ctx.markSessionDirty(false);
        ctx.updateEditingSessionUI();
        ctx.showToast('Cleared deleted session.');
        return;
      }
      ctx.loadSessionIntoBuilder(pending);
      ctx.showToast('Loaded latest saved version from Cloud.');
    };
  }

  const keepLocalEditsBtn = document.getElementById('keepLocalSessionEditsBtn');
  if (keepLocalEditsBtn) {
    keepLocalEditsBtn.onclick = () => {
      const pending = ctx.getPendingCloudConflictSession();
      if (pending && pending.updatedAt) {
        ctx.setLoadedEditingSessionUpdatedAt(Number(pending.updatedAt || Date.now()));
      }
      ctx.hideSessionCloudConflictBanner();
      ctx.markSessionDirty(true);
      ctx.showToast('Keeping your current edits — click Save Changes to overwrite.');
    };
  }

  const closeDrawerBtn = document.getElementById('closeInBuilderDrillDrawerBtn');
  const doneDrawerBtn = document.getElementById('doneInBuilderDrillDrawerBtn');
  const drawerBackdrop = document.getElementById('inBuilderDrillDrawerBackdrop');
  const drawerSearchInp = document.getElementById('drawerDrillSearchInput');
  const drawerCatSel = document.getElementById('drawerDrillCategoryFilter') as HTMLSelectElement | null;
  const drawerSubCatSel = document.getElementById('drawerDrillSubCategoryFilter') as HTMLSelectElement | null;
  const drawerTagSel = document.getElementById('drawerDrillTagFilter') as HTMLSelectElement | null;
  const drawerTargetSel = document.getElementById('drawerInsertTargetSelect');

  const openBuilderDrillSearchBtn = document.getElementById('openBuilderDrillSearchBtn');
  if (openBuilderDrillSearchBtn && typeof ctx.openInBuilderDrillDrawer === 'function') {
    openBuilderDrillSearchBtn.onclick = () => ctx.openInBuilderDrillDrawer!({ targetPartIdx: -1 });
  }
  if (closeDrawerBtn) closeDrawerBtn.onclick = ctx.closeInBuilderDrillDrawer;
  if (doneDrawerBtn) doneDrawerBtn.onclick = ctx.closeInBuilderDrillDrawer;
  if (drawerBackdrop) {
    drawerBackdrop.addEventListener('click', (e) => {
      if (e.target === drawerBackdrop) ctx.closeInBuilderDrillDrawer();
    });
  }
  const moreFiltersToggleBtn = document.getElementById('drawerMoreFiltersToggleBtn');
  const moreFiltersPanel = document.getElementById('drawerMoreFiltersPanel');
  if (moreFiltersToggleBtn && moreFiltersPanel) {
    moreFiltersToggleBtn.onclick = () => {
      const isOpen = moreFiltersPanel.style.display !== 'none';
      moreFiltersPanel.style.display = isOpen ? 'none' : 'block';
      moreFiltersToggleBtn.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
    };
  }
  if (drawerSearchInp) {
    const scheduleDrawerSearch = createDebouncedScheduler(() => ctx.renderInBuilderDrillDrawerList(), 150);
    drawerSearchInp.oninput = () => scheduleDrawerSearch.schedule();
  }
  if (drawerCatSel) {
    drawerCatSel.onchange = () => {
      if (drawerSubCatSel) drawerSubCatSel.value = 'ALL';
      if (drawerTagSel) drawerTagSel.value = 'ALL';
      ctx.renderInBuilderDrillDrawerList();
    };
  }
  if (drawerSubCatSel) {
    drawerSubCatSel.onchange = () => {
      if (drawerTagSel) drawerTagSel.value = 'ALL';
      ctx.renderInBuilderDrillDrawerList();
    };
  }
  if (drawerTagSel) drawerTagSel.onchange = ctx.renderInBuilderDrillDrawerList;
  if (drawerTargetSel) (drawerTargetSel as HTMLSelectElement).onchange = ctx.renderInBuilderDrillDrawerList;

  const closeVideoModalBtn = document.getElementById('closeInBuilderVideoModalBtn');
  const doneVideoModalBtn = document.getElementById('doneInBuilderVideoModalBtn');
  const videoPickerBackdrop = document.getElementById('inBuilderVideoPickerModal');
  const videoSearchInp = document.getElementById('inBuilderVideoSearchInput');
  const videoCatSel = document.getElementById('inBuilderVideoCategoryFilter') as HTMLSelectElement | null;
  const videoSubSel = document.getElementById('inBuilderVideoSubCategoryFilter') as HTMLSelectElement | null;

  if (closeVideoModalBtn) closeVideoModalBtn.onclick = ctx.closeInBuilderVideoPickerModal;
  if (doneVideoModalBtn) doneVideoModalBtn.onclick = ctx.closeInBuilderVideoPickerModal;
  if (videoPickerBackdrop) {
    videoPickerBackdrop.addEventListener('click', (e) => {
      if (e.target === videoPickerBackdrop) ctx.closeInBuilderVideoPickerModal();
    });
  }
  if (videoSearchInp) {
    const scheduleVideoPickerSearch = createDebouncedScheduler(() => ctx.renderInBuilderVideoPickerList(), 150);
    videoSearchInp.oninput = () => scheduleVideoPickerSearch.schedule();
  }
  if (videoCatSel) {
    videoCatSel.onchange = () => {
      if (videoSubSel) videoSubSel.value = 'ALL';
      ctx.renderInBuilderVideoPickerList();
    };
  }
  if (videoSubSel) videoSubSel.onchange = ctx.renderInBuilderVideoPickerList;

  const addSessionPartByType = (rawType: string | null) => {
    addSessionPartToBuilderTask(rawType, { fromPlusMenu: false }, {
      getCurrentSessionParts: ctx.getCurrentSessionParts,
      getHiddenBuilderPhases: () => (typeof ctx.getHiddenBuilderPhases === 'function' ? ctx.getHiddenBuilderPhases() : []),
      setHiddenBuilderPhases: phases => ctx.setHiddenBuilderPhases?.(phases),
      getBuilderTabOrder: () => (typeof ctx.getBuilderTabOrder === 'function' ? ctx.getBuilderTabOrder() : []),
      setBuilderTabOrder: order => ctx.setBuilderTabOrder?.(order),
      setActiveBuilderPhaseTab: tab => ctx.setActiveBuilderPhaseTab?.(tab),
      buildDefaultScrimmageSlots: ctx.buildDefaultScrimmageSlots,
      markSessionDirty: ctx.markSessionDirty,
      updateEditingSessionUI: ctx.updateEditingSessionUI,
      renderSessionParts: ctx.renderSessionParts,
      showToast: ctx.showToast
    });
  };

  document.querySelectorAll('.quick-add-part-btn').forEach(btn => {
    (btn as HTMLElement).onclick = function() {
      addSessionPartByType((this as HTMLElement).getAttribute('data-part-type'));
    };
  });

  const duplicateCurrentSessionBtn = document.getElementById('duplicateCurrentSessionBtn');
  if (duplicateCurrentSessionBtn) {
    duplicateCurrentSessionBtn.onclick = () => {
      const parts = ctx.getCurrentSessionParts();
      const ttPart = parts.find(isTeamTalkPart);
      ctx.duplicateSessionObject({
        title: (document.getElementById('sessionTitleInput') as HTMLInputElement | null)?.value || 'Training Session',
        time: ((document.getElementById('sessionTimeInput') as HTMLInputElement | null)?.value || '').trim(),
        coach: (document.getElementById('sessionCoachInput') as HTMLInputElement | null)?.value || 'Ambassadors FC Staff',
        sessionCoachingPoints: String((ttPart && ttPart.coachingPoints) || '').trim(),
        parts
      });
    };
  }

  let saveAsNewCopyRequested = false;
  const performSaveSession = () => {
      const activeTeam = ctx.getActiveTeamName();
      if (!activeTeam) return ctx.showToast('Join a team first to save sessions.');
      const attendanceSnapshot = ctx.getRosterPlayers().map(p => {
        normalizePlayerAttendanceModel(p);
        return {
          name: p.name,
          status: p.attendanceStatus,
          reason: p.attendanceStatus === 'present' ? '' : (p.absenceReason || '')
        };
      });

      const parts = ctx.getCurrentSessionParts();
      const ttPart = parts.find(isTeamTalkPart);
      const savedSessions = ctx.getSavedSessions();
      const sessTitle = ((document.getElementById('sessionTitleInput') as HTMLInputElement | null)?.value || 'Training Session').trim();
      const sessDate = (document.getElementById('sessionDateInput') as HTMLInputElement | null)?.value || getLocalTodayIso();
      const sessTime = ((document.getElementById('sessionTimeInput') as HTMLInputElement | null)?.value || '').trim();

      let targetSessId = ctx.getCurrentEditingSessionId();
      if (!targetSessId && !saveAsNewCopyRequested) {
        const normTitle = sessTitle.toLowerCase();
        const normTime = sessTime.toLowerCase();
        const existingMatch = savedSessions.find(s => {
          if (!s || String(s.date || '') !== sessDate) return false;
          const sTitle = String(s.title || '').trim().toLowerCase();
          const sTime = String(s.time || '').trim().toLowerCase();
          if (sTitle === normTitle && (!sTime || !normTime || sTime === normTime)) return true;
          if (s.isPlaceholder && sTime === normTime && (!sTitle || sTitle === 'training session' || sTitle === 'team training')) return true;
          return false;
        });
        if (existingMatch && existingMatch.id) {
          targetSessId = existingMatch.id;
        }
      }
      saveAsNewCopyRequested = false;
      targetSessId = targetSessId || ('sess_' + Date.now());

      const idx = savedSessions.findIndex(s => s.id === targetSessId);
      const prev = idx >= 0 ? savedSessions[idx] : null;
      const isPlaceholder = parts.length === 0;
      const shouldNotifyPlan = !isPlaceholder && (!prev || Boolean(prev.isPlaceholder) || !prev.notifiedPostedAt);
      const u = typeof ctx.getCurrentUser === 'function' ? ctx.getCurrentUser() : null;
      const authorEmail = String((prev && prev.createdByEmail) || (u && u.email) || '').trim().toLowerCase();
      const authorName = String(
        (prev && prev.createdByName) ||
          (u && u.displayName) ||
          (authorEmail ? authorEmail.split('@')[0] : '') ||
          ((document.getElementById('sessionCoachInput') as HTMLInputElement | null)?.value || 'Ambassadors FC Staff')
      ).trim();
      const validHiddenSet = new Set<string>(DEFAULT_MOVABLE_PHASE_KEYS);
      const hiddenPhaseTabs =
        typeof ctx.getHiddenBuilderPhases === 'function'
          ? ctx.getHiddenBuilderPhases().filter(k => validHiddenSet.has(k))
          : [];
      const tabOrder =
        typeof ctx.getBuilderTabOrder === 'function' ? [...ctx.getBuilderTabOrder()] : [];
      const sessRecord: Record<string, any> = {
        id: targetSessId,
        team: activeTeam,
        title: sessTitle,
        date: sessDate,
        time: sessTime,
        coach: (document.getElementById('sessionCoachInput') as HTMLInputElement | null)?.value || 'Ambassadors FC Staff',
        createdByName: authorName,
        createdByEmail: authorEmail,
        sessionCoachingPoints: String((ttPart && ttPart.coachingPoints) || '').trim(),
        parts: JSON.parse(JSON.stringify(parts)),
        hiddenPhaseTabs,
        tabOrder,
        isPlaceholder,
        isDemoSeed: false,
        notifiedPostedAt: shouldNotifyPlan ? Date.now() : (prev && prev.notifiedPostedAt ? prev.notifiedPostedAt : 0),
        updatedAt: Date.now(),
        attendanceSnapshot
      };
      if (idx >= 0) savedSessions[idx] = sessRecord;
      else savedSessions.push(sessRecord);
      if (shouldNotifyPlan && typeof ctx.publishActivityNotification === 'function') {
        ctx.publishActivityNotification({
          kind: 'session_plan_posted',
          teamName: activeTeam,
          entityId: sessRecord.id,
          entityType: 'session',
          title: sessRecord.title,
          eventDate: sessRecord.date,
          eventTime: sessRecord.time
        });
      }
      ctx.setCurrentEditingSessionId(sessRecord.id);
      ctx.setLoadedEditingSessionUpdatedAt(sessRecord.updatedAt);
      ctx.hideSessionCloudConflictBanner();

      ctx.recordEventAttendanceSnapshot({
        eventId: sessRecord.id,
        eventType: 'session',
        title: sessRecord.title,
        date: sessRecord.date
      });

      ctx.setIsSessionReadOnlyView(true);
      ctx.setScrimmageEditUnlocked?.(false);
      ctx.markSessionDirty(false);
      ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderCalendar();
      ctx.renderRoster();
      ctx.renderSessionParts();
      ctx.showToast('Saved "' + sessRecord.title + '"!');
  };
  document.addEventListener('afc:save-session', performSaveSession);

  document.addEventListener('afc:edit-saved-session', () => {
    ctx.setIsSessionReadOnlyView(false);
    ctx.setScrimmageEditUnlocked?.(false);
    ctx.setSessionEditBannerDismissed(false);
    ctx.updateEditingSessionUI();
    ctx.updateStickyActionBar();
    ctx.renderSessionParts();
    document.getElementById('sessionTitleInput')?.focus();
  });

  const cancelEditSavedSessionBtn = document.getElementById('cancelEditSavedSessionBtn');
  if (cancelEditSavedSessionBtn) cancelEditSavedSessionBtn.onclick = () => {
    ctx.setIsSessionReadOnlyView(true);
    ctx.setScrimmageEditUnlocked?.(false);
    ctx.updateEditingSessionUI();
    ctx.updateStickyActionBar();
    ctx.renderSessionParts();
  };

  const saveAsNewSessionCopyBtn = document.getElementById('saveAsNewSessionCopyBtn');
  if (saveAsNewSessionCopyBtn) saveAsNewSessionCopyBtn.onclick = () => {
    saveAsNewCopyRequested = true;
    ctx.setCurrentEditingSessionId(null);
    const titleInp = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
    if (titleInp && titleInp.value && !/\(Copy\)/i.test(titleInp.value)) titleInp.value = titleInp.value.trim() + ' (Copy)';
    performSaveSession();
  };

  const deleteCurrentSessionBtn = document.getElementById('deleteCurrentSessionBtn');
  if (deleteCurrentSessionBtn) {
    deleteCurrentSessionBtn.onclick = () => {
      const id = ctx.getCurrentEditingSessionId();
      if (!id) return ctx.showToast('No saved calendar session selected.');
      ctx.openDeleteCalendarEventModal('session', id);
    };
  }

  const resetToFreshBlankSession = (toastMsg: string) => {
    ctx.setCurrentEditingSessionId(null);
    ctx.setIsSessionReadOnlyView(false);
    ctx.setScrimmageEditUnlocked?.(false);
    ctx.setHiddenBuilderPhases?.([]);
    ctx.setBuilderTabOrder?.([]);
    if (typeof ctx.setActiveBuilderPhaseTab === 'function') ctx.setActiveBuilderPhaseTab('teamtalk');
    ctx.updateEditingSessionUI();
    const titleEl = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
    if (titleEl) titleEl.value = 'New Training Session';
    const sessTimeEl = document.getElementById('sessionTimeInput') as HTMLInputElement | null;
    if (sessTimeEl) sessTimeEl.value = '';
    ctx.setCurrentSessionParts([createTeamTalkStandardPart()]);
    ctx.markSessionDirty(false);
    ctx.renderSessionParts();
    ctx.showToast(toastMsg);
  };

  const exitEditingSessionModeBtn = document.getElementById('exitEditingSessionModeBtn');
  if (exitEditingSessionModeBtn) {
    exitEditingSessionModeBtn.onclick = () => resetToFreshBlankSession('Started fresh session plan!');
  }

  const newBlankSessBtn = document.getElementById('newBlankSessionBtn');
  if (newBlankSessBtn) {
    newBlankSessBtn.onclick = () => resetToFreshBlankSession('Started blank session with Session Focus & Team Talk!');
  }

  const loadStandardTemplateBtn = document.getElementById('loadStandardTemplateBtn');
  if (loadStandardTemplateBtn) {
    loadStandardTemplateBtn.onclick = () => {
      ctx.setCurrentEditingSessionId(null);
      ctx.setIsSessionReadOnlyView(false);
      ctx.setScrimmageEditUnlocked?.(false);
      ctx.setHiddenBuilderPhases?.([]);
      ctx.setBuilderTabOrder?.([]);
      if (typeof ctx.setActiveBuilderPhaseTab === 'function') ctx.setActiveBuilderPhaseTab('teamtalk');
      ctx.updateEditingSessionUI();
      const titleInp = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
      if (titleInp && (!titleInp.value || titleInp.value === 'New Training Session')) {
        titleInp.value = 'Training Session';
      }
      ctx.setCurrentSessionParts(ctx.buildStandard5PartTemplate());
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Loaded Standard Template: Team Talk → Warm-Up → Technical → Technical → Scrimmage → Devotional');
    };
  }

  const toggleCleanBtn = document.getElementById('toggleCleanPreviewBtn');
  const exitCleanBtn = document.getElementById('exitCleanPreviewBtn');
  if (toggleCleanBtn) toggleCleanBtn.onclick = () => document.body.classList.add('clean-preview-mode');
  if (exitCleanBtn) exitCleanBtn.onclick = () => document.body.classList.remove('clean-preview-mode');

  const trialModal = document.getElementById('trialPlayerModal');
  const trialNameInp = document.getElementById('trialPlayerNameInput') as HTMLInputElement | null;
  const trialPosInp = document.getElementById('trialPlayerPositionsInput') as HTMLInputElement | null;
  const trialFootSel = document.getElementById('trialPlayerFootSelect') as HTMLSelectElement | null;
  const closeTrialBtn = document.getElementById('closeTrialPlayerModalBtn');
  const cancelTrialBtn = document.getElementById('cancelTrialPlayerModalBtn');
  const saveTrialBtn = document.getElementById('saveTrialPlayerModalBtn');
  let activeTrialTargetPartIdx = -1;

  (globalThis as any).openTrialPlayerModal = function(partIdx: number) {
    activeTrialTargetPartIdx = partIdx;
    if (trialNameInp) trialNameInp.value = '';
    if (trialPosInp) trialPosInp.value = '';
    if (trialFootSel) trialFootSel.value = '';
    if (trialModal) trialModal.classList.add('open');
    setTimeout(() => { if (trialNameInp) trialNameInp.focus(); }, 30);
  };

  const closeTrialModal = () => {
    if (trialModal) trialModal.classList.remove('open');
    activeTrialTargetPartIdx = -1;
  };

  const saveTrialFromModal = () => {
    const part = ctx.getCurrentSessionParts()[activeTrialTargetPartIdx];
    if (!part) return closeTrialModal();
    const rawName = (trialNameInp ? trialNameInp.value : '').trim();
    if (!rawName) return ctx.showToast('Enter the trial player\'s name first.');
    const parsedFromName = parseSingleRosterEntry(rawName);
    const cleanName = parsedFromName ? parsedFromName.name : rawName;
    const extraPosRaw = (trialPosInp ? trialPosInp.value : '').trim();
    const combinedPos = [
      ...(parsedFromName && Array.isArray(parsedFromName.positions) ? parsedFromName.positions : []),
      ...extraPosRaw.split(/[,/|&]+/).map(s => s.trim().toUpperCase()).filter(Boolean)
    ];
    const uniquePositions = Array.from(new Set(combinedPos));
    const footVal = trialFootSel ? trialFootSel.value : '';

    if (!Array.isArray(part.scrimmageGuests)) part.scrimmageGuests = [];
    const pool = ctx.getScrimmagePoolPlayers(part);
    if (pool.some(p => p.name.toLowerCase() === cleanName.toLowerCase())) {
      return ctx.showToast(cleanName + ' is already on the scrimmage bench or field.');
    }

    part.scrimmageGuests.push({
      id: 'trial_' + Date.now(),
      name: cleanName,
      positions: uniquePositions,
      preferredFoot: footVal,
      isTrial: true
    });
    ctx.markSessionDirty(true);
    closeTrialModal();
    ctx.renderSessionParts();
    ctx.showToast('Added trial player "' + cleanName + '" to this scrimmage only.');
  };

  document.querySelectorAll('.trial-quick-pos-btn').forEach(btn => {
    (btn as HTMLElement).onclick = function() {
      if (!trialPosInp) return;
      const pos = (this as HTMLElement).getAttribute('data-pos') || '';
      if (!pos) return;
      const existing = trialPosInp.value.split(/[,/|&]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
      const idx = existing.indexOf(pos);
      if (idx >= 0) existing.splice(idx, 1);
      else existing.push(pos);
      trialPosInp.value = existing.join(', ');
    };
  });

  if (closeTrialBtn) closeTrialBtn.onclick = closeTrialModal;
  if (cancelTrialBtn) cancelTrialBtn.onclick = closeTrialModal;
  if (saveTrialBtn) saveTrialBtn.onclick = saveTrialFromModal;
  if (trialNameInp) trialNameInp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); saveTrialFromModal(); } };
  if (trialPosInp) trialPosInp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); saveTrialFromModal(); } };
  if (trialModal) {
    trialModal.addEventListener('click', (e) => {
      if (e.target === trialModal) closeTrialModal();
    });
  }

  const closeAiSynthModal = bindAiSynthModalHandlers(ctx);

  return {
    closeTrialModal,
    closeAiSynthModal
  };
}
