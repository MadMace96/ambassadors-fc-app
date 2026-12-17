import { fastClone } from '../../core/perf.ts';
import {
  createClientMutationId,
  getSessionActorMeta,
  normalizeSessionPartsWithOrder,
  reconcileSessionEdits,
  recordAppliedMutationId,
  upsertActiveEditorHeartbeat
} from '../../core/sessionSyncMerge.ts';
import {
  getLocalTodayIso,
  normalizePlayerAttendanceModel,
  resolveEffectiveSessionCoachName,
  resolveLoggedInCoachName
} from '../../shared/utils/index.ts';
import { DEFAULT_MOVABLE_PHASE_KEYS, type MovableBuilderPhaseKey } from './partsEditor.ts';
import { isTeamTalkPart } from './templates.ts';

export interface SessionSaveControllerContext {
  getActiveTeamName: () => string;
  getCurrentUser?: () => Record<string, any> | null;
  getCurrentUserRole?: () => string;
  getCurrentEditingSessionId: () => string | null;
  setCurrentEditingSessionId: (id: string | null) => void;
  setLoadedEditingSessionUpdatedAt: (ts: number) => void;
  getLoadedEditingSessionVersion?: () => number;
  setLoadedEditingSessionVersion?: (v: number) => void;
  getLoadedEditingSessionBase?: () => Record<string, any> | null;
  setLoadedEditingSessionBase?: (sess: Record<string, any> | null) => void;
  getPendingDuplicatedFromSessionId?: () => string | null;
  setPendingDuplicatedFromSessionId?: (id: string | null) => void;
  getIsSessionSaveInFlight?: () => boolean;
  setIsSessionSaveInFlight?: (flag: boolean) => void;
  getLastDuplicateActionAt?: () => number;
  setLastDuplicateActionAt?: (ts: number) => void;
  getAppliedMutationIds?: () => Record<string, number>;
  getLatestCloudTeamSnapshots?: () => Record<string, any>;
  setSessionAutoMergeBannerText?: (msg: string) => void;
  setIsSessionReadOnlyView: (ro: boolean) => void;
  setScrimmageEditUnlocked?: (unlocked: boolean) => void;
  getPendingCloudConflictSession: () => any;
  getActiveSessionConflictState?: () => { conflicts: string[]; remoteSession: any; localSession: any } | null;
  getCurrentSessionParts: () => any[];
  setCurrentSessionParts: (parts: any[]) => void;
  getHiddenBuilderPhases?: () => MovableBuilderPhaseKey[];
  setHiddenBuilderPhases?: (phases: MovableBuilderPhaseKey[]) => void;
  getBuilderTabOrder?: () => string[];
  setBuilderTabOrder?: (order: string[]) => void;
  getSavedSessions: () => any[];
  getRosterPlayers: () => any[];
  markSessionDirty: (dirty: boolean) => void;
  hideSessionCloudConflictBanner: () => void;
  showSessionCloudConflictBanner?: (cloudSess: Record<string, any>, conflicts?: string[], localSess?: Record<string, any> | null) => void;
  updateEditingSessionUI: () => void;
  updateStickyActionBar: () => void;
  loadSessionIntoBuilder: (s: any) => void;
  duplicateSessionObject: (s: any) => void;
  recordEventAttendanceSnapshot: (meta: any) => void;
  persistCurrentTeamState: (opts?: any) => Promise<void> | void;
  renderSessionParts: () => void;
  renderCalendar: () => void;
  renderRoster: () => void;
  publishActivityNotification?: (input: any) => void;
  showToast: (msg: string) => void;
}

function getInputVal(id: string): string {
  const el = document.getElementById(id) as HTMLInputElement | null;
  return el ? el.value : '';
}

function setInputVal(id: string, val: string): void {
  const el = document.getElementById(id) as HTMLInputElement | null;
  if (el) el.value = val;
}

export function bindSessionSaveAndConflictHandlers(ctx: SessionSaveControllerContext): void {
  let saveAsNewCopyRequested = false;
  let bypassConcurrencyPromptOnce = false;

  const findLatestRemoteSession = (teamName: string, sessId: string): Record<string, any> | null => {
    const localSaved = ctx.getSavedSessions().find(s => s && s.id === sessId) || null;
    const cloudSnaps = typeof ctx.getLatestCloudTeamSnapshots === 'function' ? ctx.getLatestCloudTeamSnapshots() : {};
    const cloudTeam = cloudSnaps && cloudSnaps[teamName];
    const cloudMatch =
      cloudTeam && Array.isArray(cloudTeam.sessions)
        ? cloudTeam.sessions.find((s: any) => s && s.id === sessId) || null
        : null;
    if (!localSaved) return cloudMatch;
    if (!cloudMatch) return localSaved;
    const lVer = Number(localSaved.version || 0);
    const cVer = Number(cloudMatch.version || 0);
    if (cVer !== lVer) return cVer > lVer ? cloudMatch : localSaved;
    return Number(cloudMatch.updatedAt || 0) > Number(localSaved.updatedAt || 0) ? cloudMatch : localSaved;
  };

  const loadLatestCloudBtn = document.getElementById('loadLatestCloudSessionBtn');
  if (loadLatestCloudBtn) {
    loadLatestCloudBtn.onclick = () => {
      const conflictState = ctx.getActiveSessionConflictState?.();
      const pending = conflictState?.remoteSession || ctx.getPendingCloudConflictSession();
      if (!pending) {
        ctx.hideSessionCloudConflictBanner();
        ctx.updateStickyActionBar();
        return;
      }
      if (pending._deletedInCloud) {
        ctx.setCurrentEditingSessionId(null);
        ctx.setLoadedEditingSessionUpdatedAt(0);
        ctx.setLoadedEditingSessionVersion?.(0);
        ctx.setLoadedEditingSessionBase?.(null);
        ctx.setIsSessionReadOnlyView(false);
        ctx.setScrimmageEditUnlocked?.(false);
        ctx.hideSessionCloudConflictBanner();
        ctx.markSessionDirty(false);
        ctx.updateEditingSessionUI();
        ctx.showToast('Cleared deleted session.');
        return;
      }
      ctx.hideSessionCloudConflictBanner();
      ctx.loadSessionIntoBuilder(pending);
      ctx.showToast('Loaded latest saved version.');
    };
  }

  const keepLocalEditsBtn = document.getElementById('keepLocalSessionEditsBtn');
  if (keepLocalEditsBtn) {
    keepLocalEditsBtn.onclick = () => {
      const conflictState = ctx.getActiveSessionConflictState?.();
      const pending = conflictState?.remoteSession || ctx.getPendingCloudConflictSession();
      if (pending) {
        ctx.setLoadedEditingSessionUpdatedAt(Number(pending.updatedAt || Date.now()));
        ctx.setLoadedEditingSessionVersion?.(Math.max(1, Number(pending.version || 1)));
        ctx.setLoadedEditingSessionBase?.(fastClone(pending));
      }
      bypassConcurrencyPromptOnce = true;
      ctx.hideSessionCloudConflictBanner();
      ctx.markSessionDirty(true);
      const saveBtn = document.getElementById('saveSessionBtn') as HTMLButtonElement | null;
      if (saveBtn) void executeSessionSave();
      else ctx.showToast('Keeping your edits — click Save Changes to overwrite.');
    };
  }

  const saveConflictCopyBtn = document.getElementById('saveConflictCopySessionBtn');
  if (saveConflictCopyBtn) {
    saveConflictCopyBtn.onclick = () => {
      if (ctx.getCurrentUserRole?.() === 'Team Manager' || ctx.getCurrentUserRole?.() === 'Player') return;
      const conflictState = ctx.getActiveSessionConflictState?.();
      const pending = conflictState?.remoteSession || ctx.getPendingCloudConflictSession();
      const originId = (pending && pending.id) || ctx.getCurrentEditingSessionId() || null;
      const curTitle = (getInputVal('sessionTitleInput') || 'Training Session').trim();
      const baseTitle = curTitle.replace(/\s*-\s*Conflict Copy$/i, '').replace(/\s*\(Copy\)$/i, '').trim();
      setInputVal('sessionTitleInput', baseTitle + ' - Conflict Copy');
      const nowTs = Date.now();
      const clonedParts = ctx.getCurrentSessionParts().map((p: any, idx: number) => {
        const copy = fastClone(p);
        copy.id = 'part_' + nowTs + '_' + idx + '_' + Math.random().toString(36).slice(2, 5);
        return copy;
      });
      ctx.setCurrentSessionParts(clonedParts);
      ctx.setPendingDuplicatedFromSessionId?.(originId);
      ctx.setCurrentEditingSessionId(null);
      ctx.setLoadedEditingSessionBase?.(null);
      ctx.setLoadedEditingSessionVersion?.(0);
      saveAsNewCopyRequested = true;
      bypassConcurrencyPromptOnce = true;
      ctx.hideSessionCloudConflictBanner();
      void executeSessionSave();
    };
  }

  const duplicateCurrentSessionBtn = document.getElementById('duplicateCurrentSessionBtn');
  if (duplicateCurrentSessionBtn) {
    duplicateCurrentSessionBtn.onclick = () => {
      if (ctx.getCurrentUserRole?.() === 'Team Manager' || ctx.getCurrentUserRole?.() === 'Player') return;
      const now = Date.now();
      const lastDup = ctx.getLastDuplicateActionAt ? ctx.getLastDuplicateActionAt() : 0;
      if (now - lastDup < 800) return;
      ctx.setLastDuplicateActionAt?.(now);
      const parts = ctx.getCurrentSessionParts();
      const ttPart = parts.find(isTeamTalkPart);
      const u = typeof ctx.getCurrentUser === 'function' ? ctx.getCurrentUser() : null;
      ctx.duplicateSessionObject({
        id: ctx.getCurrentEditingSessionId() || undefined,
        title: getInputVal('sessionTitleInput') || 'Training Session',
        time: getInputVal('sessionTimeInput').trim(),
        coach: resolveEffectiveSessionCoachName(getInputVal('sessionCoachInput'), undefined, u),
        sessionCoachingPoints: String((ttPart && ttPart.coachingPoints) || '').trim(),
        hiddenPhaseTabs: ctx.getHiddenBuilderPhases ? ctx.getHiddenBuilderPhases() : [],
        tabOrder: ctx.getBuilderTabOrder ? ctx.getBuilderTabOrder() : [],
        parts
      });
    };
  }

  const executeSessionSave = async () => {
    if (ctx.getCurrentUserRole?.() === 'Team Manager' || ctx.getCurrentUserRole?.() === 'Player') return;
    if (ctx.getIsSessionSaveInFlight?.()) return;
    const activeTeam = ctx.getActiveTeamName();
    if (!activeTeam) {
      saveAsNewCopyRequested = false;
      bypassConcurrencyPromptOnce = false;
      ctx.showToast('Join a team first to save sessions.');
      return;
    }

    const saveBtn = document.getElementById('saveSessionBtn') as HTMLButtonElement | null;
    ctx.setIsSessionSaveInFlight?.(true);
    if (saveBtn) saveBtn.disabled = true;

    try {
      const nowTs = Date.now();
      const actor = getSessionActorMeta(ctx.getCurrentUser ? ctx.getCurrentUser() : null);
      const attendanceSnapshot = ctx.getRosterPlayers().map(p => {
        normalizePlayerAttendanceModel(p);
        return {
          name: p.name,
          status: p.attendanceStatus,
          reason: p.attendanceStatus === 'present' ? '' : p.absenceReason || ''
        };
      });

      const rawParts = ctx.getCurrentSessionParts();
      const parts = normalizeSessionPartsWithOrder(rawParts, actor, nowTs);
      const ttPart = parts.find(isTeamTalkPart);
      const savedSessions = ctx.getSavedSessions();
      const sessTitle = (getInputVal('sessionTitleInput') || 'Training Session').trim();
      const sessDate = getInputVal('sessionDateInput') || getLocalTodayIso();
      const sessTime = getInputVal('sessionTimeInput').trim();

      let targetSessId = ctx.getCurrentEditingSessionId();
      if (!targetSessId && !saveAsNewCopyRequested && !ctx.getPendingDuplicatedFromSessionId?.()) {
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
        if (existingMatch && existingMatch.id) targetSessId = existingMatch.id;
      }

      const isExplicitNewCopy = Boolean(saveAsNewCopyRequested);
      saveAsNewCopyRequested = false;
      targetSessId = targetSessId || ('sess_' + nowTs + '_' + Math.random().toString(36).slice(2, 5));

      const prevIdx = savedSessions.findIndex(s => s && s.id === targetSessId);
      const prev = prevIdx >= 0 ? savedSessions[prevIdx] : null;
      const isPlaceholder = parts.length === 0;
      const shouldNotifyPlan = !isPlaceholder && (!prev || Boolean(prev.isPlaceholder) || !prev.notifiedPostedAt);
      const u = typeof ctx.getCurrentUser === 'function' ? ctx.getCurrentUser() : null;
      const authorEmail = String((prev && prev.createdByEmail) || (u && u.email) || '').trim().toLowerCase();
      const coachInputVal = getInputVal('sessionCoachInput').trim();
      const resolvedCoach = resolveEffectiveSessionCoachName(coachInputVal, prev?.createdByName, u);
      const authorName = String((prev && prev.createdByName) || resolveLoggedInCoachName(u, resolvedCoach)).trim();
      const validHiddenSet = new Set<string>(DEFAULT_MOVABLE_PHASE_KEYS);
      const hiddenPhaseTabs =
        typeof ctx.getHiddenBuilderPhases === 'function'
          ? ctx.getHiddenBuilderPhases().filter(k => validHiddenSet.has(k))
          : [];
      const tabOrder = typeof ctx.getBuilderTabOrder === 'function' ? [...ctx.getBuilderTabOrder()] : [];
      const duplicatedFrom =
        ctx.getPendingDuplicatedFromSessionId?.() || (prev && prev.duplicatedFromSessionId) || null;
      const baseVer = Math.max(
        Number(ctx.getLoadedEditingSessionVersion?.() || 0),
        Number(prev?.version || 0)
      );
      const mutationId = createClientMutationId('save');

      const draftRecord: Record<string, any> = {
        id: targetSessId,
        sessionId: targetSessId,
        duplicatedFromSessionId: duplicatedFrom,
        clientMutationId: mutationId,
        version: baseVer + 1,
        lastEditedByUserId: actor.userId,
        lastEditedByDeviceId: actor.deviceId,
        lastEditedAt: nowTs,
        activeEditors: upsertActiveEditorHeartbeat(prev?.activeEditors, actor, nowTs),
        status: 'active',
        team: activeTeam,
        title: sessTitle,
        date: sessDate,
        time: sessTime,
        coach: resolvedCoach,
        createdByName: authorName,
        createdByEmail: authorEmail,
        sessionCoachingPoints: String((ttPart && ttPart.coachingPoints) || '').trim(),
        parts,
        hiddenPhaseTabs,
        tabOrder,
        isPlaceholder,
        isDemoSeed: false,
        notifiedPostedAt: shouldNotifyPlan ? nowTs : (prev && prev.notifiedPostedAt ? prev.notifiedPostedAt : 0),
        updatedAt: nowTs,
        attendanceSnapshot
      };

      let finalRecord = draftRecord;
      const shouldCheckConcurrency = Boolean(!isExplicitNewCopy && !bypassConcurrencyPromptOnce && prev);
      bypassConcurrencyPromptOnce = false;

      if (shouldCheckConcurrency) {
        const latestRemote = findLatestRemoteSession(activeTeam, targetSessId);
        const baseSess = ctx.getLoadedEditingSessionBase?.() || prev;
        if (latestRemote && baseSess) {
          const rec = reconcileSessionEdits(baseSess, draftRecord as any, latestRemote as any, actor);
          if (rec.outcome === 'conflict') {
            ctx.showSessionCloudConflictBanner?.(latestRemote, rec.conflicts, draftRecord);
            ctx.updateStickyActionBar();
            ctx.showToast('Conflict detected — review changes before saving.');
            return;
          }
          if (rec.outcome === 'auto_merged' && rec.mergedSession) {
            finalRecord = rec.mergedSession;
            ctx.setCurrentSessionParts(fastClone(finalRecord.parts || []));
            setInputVal('sessionTitleInput', finalRecord.title || '');
            setInputVal('sessionDateInput', finalRecord.date || getLocalTodayIso());
            setInputVal('sessionTimeInput', finalRecord.time || '');
            setInputVal('sessionCoachInput', finalRecord.coach || '');
            if (typeof ctx.setHiddenBuilderPhases === 'function') {
              ctx.setHiddenBuilderPhases((finalRecord.hiddenPhaseTabs || []) as MovableBuilderPhaseKey[]);
            }
            if (typeof ctx.setBuilderTabOrder === 'function') {
              ctx.setBuilderTabOrder(Array.isArray(finalRecord.tabOrder) ? finalRecord.tabOrder : []);
            }
            const mergedLabels = (rec.mergedSections || []).join(', ');
            ctx.setSessionAutoMergeBannerText?.(
              'Auto-merged updates from another editor' + (mergedLabels ? ' (' + mergedLabels + ')' : '') + '.'
            );
          }
        }
      }

      if (ctx.getAppliedMutationIds) {
        recordAppliedMutationId(ctx.getAppliedMutationIds(), finalRecord.clientMutationId, nowTs);
      }

      const saveIdx = savedSessions.findIndex(s => s && s.id === finalRecord.id);
      if (saveIdx >= 0) savedSessions[saveIdx] = finalRecord;
      else savedSessions.push(finalRecord);

      if (shouldNotifyPlan && typeof ctx.publishActivityNotification === 'function') {
        ctx.publishActivityNotification({
          kind: 'session_plan_posted',
          teamName: activeTeam,
          entityId: finalRecord.id,
          entityType: 'session',
          title: finalRecord.title,
          eventDate: finalRecord.date,
          eventTime: finalRecord.time
        });
      }

      ctx.setPendingDuplicatedFromSessionId?.(null);
      ctx.setCurrentEditingSessionId(finalRecord.id);
      ctx.setCurrentSessionParts(fastClone(finalRecord.parts || []));
      ctx.setLoadedEditingSessionUpdatedAt(Number(finalRecord.updatedAt || nowTs));
      ctx.setLoadedEditingSessionVersion?.(Math.max(1, Number(finalRecord.version || 1)));
      ctx.setLoadedEditingSessionBase?.(fastClone(finalRecord));
      ctx.hideSessionCloudConflictBanner();

      ctx.recordEventAttendanceSnapshot({
        eventId: finalRecord.id,
        eventType: 'session',
        title: finalRecord.title,
        date: finalRecord.date
      });

      ctx.setIsSessionReadOnlyView(true);
      ctx.setScrimmageEditUnlocked?.(false);
      ctx.markSessionDirty(false);
      await ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderCalendar();
      ctx.renderRoster();
      ctx.renderSessionParts();
      ctx.showToast(
        finalRecord !== draftRecord
          ? 'Auto-merged & saved "' + finalRecord.title + '"!'
          : 'Saved "' + finalRecord.title + '" & attendance log to Calendar!'
      );
    } finally {
      ctx.setIsSessionSaveInFlight?.(false);
      if (saveBtn) saveBtn.disabled = false;
    }
  };

  const saveSessionBtn = document.getElementById('saveSessionBtn');
  if (saveSessionBtn) {
    saveSessionBtn.onclick = () => {
      void executeSessionSave();
    };
  }

  const saveAsNewSessionCopyBtn = document.getElementById('saveAsNewSessionCopyBtn');
  if (saveAsNewSessionCopyBtn) {
    saveAsNewSessionCopyBtn.onclick = () => {
      if (ctx.getCurrentUserRole?.() === 'Team Manager' || ctx.getCurrentUserRole?.() === 'Player') return;
      if (ctx.getIsSessionSaveInFlight?.()) return;
      const sourceId = ctx.getCurrentEditingSessionId();
      ctx.setPendingDuplicatedFromSessionId?.(sourceId);
      saveAsNewCopyRequested = true;
      bypassConcurrencyPromptOnce = true;
      ctx.setCurrentEditingSessionId(null);
      const titleInp = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
      if (titleInp && titleInp.value && !/\(Copy\)/i.test(titleInp.value)) {
        titleInp.value = titleInp.value.trim() + ' (Copy)';
      }
      const nowTs = Date.now();
      ctx.setCurrentSessionParts(
        ctx.getCurrentSessionParts().map((p: any, idx: number) => {
          const copy = fastClone(p);
          copy.id = 'part_' + nowTs + '_' + idx + '_' + Math.random().toString(36).slice(2, 5);
          return copy;
        })
      );
      void executeSessionSave();
    };
  }
}
