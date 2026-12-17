import { ensureStandardTeamTalkPart } from '../features/session-builder/templates.ts';
import type { SessionPart } from '../shared/contracts.ts';
import { normalizePlayerAttendanceModel } from '../shared/utils/evaluation.ts';
import { getLocalTodayIso, resolveEffectiveSessionCoachName } from '../shared/utils/text.ts';
import type { CloudTeamSyncContext } from './cloudTeamPersistence.ts';
import { fastClone } from './perf.ts';
import {
  getClientDeviceId,
  getSessionActorMeta,
  reconcileSessionEdits
} from './sessionSyncMerge.ts';

function readCurrentOpenSessionDraft(updatedSess: Record<string, any>, ctx: CloudTeamSyncContext) {
  const titleVal = ((document.getElementById('sessionTitleInput') as HTMLInputElement | null)?.value ?? updatedSess.title ?? '').trim();
  const dateVal = (document.getElementById('sessionDateInput') as HTMLInputElement | null)?.value || updatedSess.date || getLocalTodayIso();
  const timeVal = ((document.getElementById('sessionTimeInput') as HTMLInputElement | null)?.value ?? updatedSess.time ?? '').trim();
  const coachVal = resolveEffectiveSessionCoachName(
    (document.getElementById('sessionCoachInput') as HTMLInputElement | null)?.value,
    updatedSess.createdByName,
    ctx.currentUser
  );
  const attSnap = (ctx.getRosterPlayers() || []).map((p: any) => {
    normalizePlayerAttendanceModel(p);
    return {
      name: p.name,
      status: p.attendanceStatus || 'present',
      reason: p.attendanceStatus === 'present' ? '' : (p.absenceReason || '')
    };
  });
  return {
    ...fastClone(updatedSess),
    title: titleVal,
    date: dateVal,
    time: timeVal,
    coach: coachVal,
    parts: fastClone(ctx.getCurrentSessionParts() || []),
    attendanceSnapshot: attSnap
  };
}

function applySessionFieldsToBuilderDom(sess: Record<string, any>, ctx: CloudTeamSyncContext) {
  const titleInp = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
  const dateInp = document.getElementById('sessionDateInput') as HTMLInputElement | null;
  const timeInp = document.getElementById('sessionTimeInput') as HTMLInputElement | null;
  const coachInp = document.getElementById('sessionCoachInput') as HTMLInputElement | null;
  if (titleInp) titleInp.value = sess.title || '';
  if (dateInp) dateInp.value = sess.date || getLocalTodayIso();
  if (timeInp) timeInp.value = sess.time || '';
  if (coachInp) coachInp.value = resolveEffectiveSessionCoachName(sess.coach, sess.createdByName, ctx.currentUser);
  const rawParts = Array.isArray(sess.parts) ? fastClone(sess.parts) : [];
  const hiddenTabs = Array.isArray(sess.hiddenPhaseTabs) ? sess.hiddenPhaseTabs : [];
  ctx.setCurrentSessionParts(
    (hiddenTabs.includes('teamtalk')
      ? rawParts
      : ensureStandardTeamTalkPart(rawParts, sess.sessionCoachingPoints || '')) as SessionPart[]
  );
  if (Array.isArray(sess.hiddenPhaseTabs) && typeof ctx.setHiddenBuilderPhases === 'function') {
    ctx.setHiddenBuilderPhases(fastClone(sess.hiddenPhaseTabs));
  }
  if (Array.isArray(sess.tabOrder) && typeof ctx.setBuilderTabOrder === 'function') {
    ctx.setBuilderTabOrder(fastClone(sess.tabOrder));
  }
  if (Array.isArray(sess.attendanceSnapshot)) {
    const snapMap = new Map(
      sess.attendanceSnapshot
        .filter((it: any) => it && typeof it === 'object')
        .map((it: any) => [String(it.name || '').toLowerCase(), it])
    );
    (ctx.getRosterPlayers() || []).forEach((p: any) => {
      const m = snapMap.get(String(p?.name || '').toLowerCase());
      if (m) {
        p.attendanceStatus = m.status || 'present';
        p.present = p.attendanceStatus === 'present';
        p.absenceReason = m.reason || '';
      }
    });
  }
}

export function handleIncomingCloudOpenSessionTask(
  prevEditingSess: string,
  resolvedSessions: Array<Record<string, any>>,
  ctx: CloudTeamSyncContext
): void {
  const updatedSess = resolvedSessions.find((s: Record<string, any>) => s.id === prevEditingSess);
  const hasUnsavedSessionChanges = ctx.getHasUnsavedSessionChanges();
  if (!updatedSess) {
    if (!hasUnsavedSessionChanges) {
      ctx.setCurrentEditingSessionId(null);
      ctx.setIsSessionReadOnlyView(false);
      ctx.setLoadedEditingSessionBase?.(null);
      ctx.setLoadedEditingSessionVersion?.(0);
      ctx.hideSessionCloudConflictBanner();
      ctx.updateEditingSessionUI();
      ctx.showToast('The open session was removed on another device.');
    } else {
      const titleInp = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
      ctx.showSessionCloudConflictBanner(
        {
          id: prevEditingSess,
          title: ((titleInp && titleInp.value) || 'Open Session') + ' (Removed in Cloud)',
          _deletedInCloud: true
        },
        ['Session deleted on another device'],
        null
      );
    }
    return;
  }

  const nextUpdatedTs = Number(updatedSess.updatedAt || 0);
  const nextVer = Number(updatedSess.version || 0);
  const loadedTs = Number(ctx.getLoadedEditingSessionUpdatedAt() || 0);
  const loadedVer = Number(ctx.getLoadedEditingSessionVersion ? ctx.getLoadedEditingSessionVersion() : 0);
  const myDeviceId = getClientDeviceId();
  const isContentNewer = nextVer > loadedVer || nextUpdatedTs > loadedTs;

  if (!isContentNewer) {
    ctx.updateEditingSessionUI();
    return;
  }
  if (updatedSess.lastEditedByDeviceId === myDeviceId && loadedVer > 0 && nextVer <= loadedVer) {
    ctx.setLoadedEditingSessionUpdatedAt(nextUpdatedTs);
    ctx.updateEditingSessionUI();
    return;
  }

  if (!hasUnsavedSessionChanges) {
    applySessionFieldsToBuilderDom(updatedSess, ctx);
    ctx.setLoadedEditingSessionUpdatedAt(nextUpdatedTs);
    ctx.setLoadedEditingSessionVersion?.(Math.max(1, nextVer || 1));
    ctx.setLoadedEditingSessionBase?.(fastClone(updatedSess));
    ctx.hideSessionCloudConflictBanner();
    ctx.updateEditingSessionUI();
    ctx.showToast('Updated open session from latest save.');
    return;
  }

  const baseSess = ctx.getLoadedEditingSessionBase ? ctx.getLoadedEditingSessionBase() : null;
  const actor = getSessionActorMeta(ctx.currentUser);
  const localDraft = readCurrentOpenSessionDraft(updatedSess, ctx);
  if (baseSess) {
    const rec = reconcileSessionEdits(baseSess as any, localDraft as any, updatedSess as any, actor);
    if (rec.outcome === 'auto_merged' && rec.mergedSession) {
      applySessionFieldsToBuilderDom(rec.mergedSession, ctx);
      ctx.setLoadedEditingSessionUpdatedAt(Number(updatedSess.updatedAt || Date.now()));
      ctx.setLoadedEditingSessionVersion?.(Math.max(1, Number(updatedSess.version || 1)));
      ctx.setLoadedEditingSessionBase?.(fastClone(updatedSess));
      ctx.hideSessionCloudConflictBanner();
      const summary = rec.mergedSections && rec.mergedSections.length ? rec.mergedSections.join(', ') : 'other sections';
      ctx.setSessionAutoMergeBannerText?.(
        'Auto-merged updates from ' + (updatedSess.lastEditedByUserId || 'another device') + ' (' + summary + ').'
      );
      ctx.updateEditingSessionUI();
      ctx.renderSessionParts();
      ctx.showToast('Auto-merged non-overlapping updates from another device.');
      return;
    }
    if (rec.outcome === 'conflict') {
      ctx.showSessionCloudConflictBanner(updatedSess, rec.conflicts, localDraft);
      return;
    }
  }
  ctx.showSessionCloudConflictBanner(updatedSess, ['Concurrent edits'], localDraft);
}
