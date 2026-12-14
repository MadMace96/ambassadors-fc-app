import { getDrillVideoUrl } from '../../shared/utils/media.ts';
import {
  DEFAULT_MOVABLE_PHASE_KEYS,
  isCustomPartTabKey,
  loadMovablePhaseOrder,
  resolvePartPhaseKey,
  resolvePartTabKey,
  type MovableBuilderPhaseKey
} from './partsEditor.ts';
import { createTeamTalkStandardPart, getSessionPartTypeDisplayLabel } from './templates.ts';

export interface AppendDrillOptions {
  stationPrefix?: string;
  targetPartIdx?: number;
}

export function appendDrillToCurrentSessionTask(
  currentSessionParts: any[],
  d: any,
  options: AppendDrillOptions = {},
  callbacks: {
    markSessionDirty: (dirty: boolean) => void;
    renderSessionParts: () => void;
  }
): boolean {
  if (!d) return false;
  const stationPrefix = String(options.stationPrefix || '').trim();
  const formattedTitle = stationPrefix ? stationPrefix + ' — ' + d.title : d.title;
  const targetPartIdx = typeof options.targetPartIdx === 'number' ? options.targetPartIdx : -1;

  const clonedVariations = Array.isArray(d.videoVariations)
    ? JSON.parse(JSON.stringify(d.videoVariations))
    : [];

  if (targetPartIdx >= 0 && currentSessionParts[targetPartIdx]) {
    const existing = currentSessionParts[targetPartIdx];
    existing.type = (d.category || existing.type || 'technical').toLowerCase();
    existing.title = formattedTitle;
    existing.duration = d.duration || existing.duration || 15;
    existing.gifUrl = d.gifUrl || '';
    existing.driveFileId = d.driveFileId || '';
    existing.driveFolderId = d.driveFolderId || '';
    existing.driveFileName = d.driveFileName || '';
    existing.youtubeUrl = getDrillVideoUrl(d);
    existing.videoUrl = getDrillVideoUrl(d);
    if (typeof d.defaultMuted === 'boolean') existing.defaultMuted = d.defaultMuted;
    existing.videoVariations = clonedVariations;
    existing.channelName = d.channelName || '';
    existing.channelUrl = d.channelUrl || '';
    existing.extraLinks = d.extraLinks || '';
    existing.coachingPoints = d.coachingPoints || '';
    existing.notes = d.notes || '';
  } else {
    const drillVidUrl = getDrillVideoUrl(d);
    currentSessionParts.push({
      id: 'part_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      type: (d.category || 'technical').toLowerCase(),
      title: formattedTitle,
      duration: d.duration || 15,
      gifUrl: d.gifUrl || '',
      driveFileId: d.driveFileId || '',
      driveFolderId: d.driveFolderId || '',
      driveFileName: d.driveFileName || '',
      youtubeUrl: drillVidUrl,
      videoUrl: drillVidUrl,
      ...(typeof d.defaultMuted === 'boolean' ? { defaultMuted: d.defaultMuted } : {}),
      videoVariations: clonedVariations,
      channelName: d.channelName || '',
      channelUrl: d.channelUrl || '',
      extraLinks: d.extraLinks || '',
      referenceLinks: '',
      teamTalkVideos: [],
      warmupVideos: [],
      coachingPoints: d.coachingPoints || '',
      notes: d.notes || '',
      scrimmageGuests: [],
      scrimmageNavy: [],
      scrimmageWhite: [],
      scrimmageNavyFormation: '4-4-2 Flat',
      scrimmageWhiteFormation: '4-4-2 Diamond',
      scrimmageNavySlots: [],
      scrimmageWhiteSlots: []
    });
  }

  callbacks.markSessionDirty(true);
  callbacks.renderSessionParts();
  return true;
}

export interface AddSessionPartTaskContext {
  getCurrentSessionParts: () => any[];
  getHiddenBuilderPhases: () => MovableBuilderPhaseKey[];
  setHiddenBuilderPhases: (phases: MovableBuilderPhaseKey[]) => void;
  getBuilderTabOrder: () => string[];
  setBuilderTabOrder: (order: string[]) => void;
  setActiveBuilderPhaseTab: (tab: string) => void;
  buildDefaultScrimmageSlots: (formationName: string, sideKey: string, assignedNames: string[], part: any) => any[];
  markSessionDirty: (dirty: boolean) => void;
  updateEditingSessionUI?: () => void;
  renderSessionParts: () => void;
  showToast: (msg: string) => void;
}

export function addSessionPartToBuilderTask(
  rawType: string | null | undefined,
  options: { fromPlusMenu?: boolean },
  ctx: AddSessionPartTaskContext
): void {
  const typeVal = String(rawType || 'technical').trim().toLowerCase();
  const parts = ctx.getCurrentSessionParts();
  const fromPlusMenu = Boolean(options && options.fromPlusMenu);

  const labelMap: Record<string, string> = {
    teamtalk: 'Session Focus & Team Talk',
    warmup: 'Warm-Up Activity',
    technical: 'Technical Practice',
    tactical: 'Tactical Game Shape',
    scrimmage: 'Scrimmage',
    devotional: 'Team Devotional',
    fitness: 'Fitness & Conditioning'
  };

  let newPartObj: any;
  if (typeVal === 'teamtalk') {
    newPartObj = createTeamTalkStandardPart();
  } else {
    newPartObj = {
      id: 'part_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      type: typeVal,
      title: labelMap[typeVal] || 'Session Activity',
      duration: 15,
      gifUrl: '',
      referenceLinks: '',
      teamTalkVideos: [],
      coachingPoints: '',
      notes: '',
      scrimmageGuests: [],
      scrimmageNavy: [],
      scrimmageWhite: [],
      scrimmageNavyFormation: '4-4-2 Flat',
      scrimmageWhiteFormation: '4-4-2 Diamond',
      scrimmageNavySlots: [],
      scrimmageWhiteSlots: []
    };
    newPartObj.scrimmageNavySlots = ctx.buildDefaultScrimmageSlots('4-4-2 Flat', 'navy', [], newPartObj);
    newPartObj.scrimmageWhiteSlots = ctx.buildDefaultScrimmageSlots('4-4-2 Diamond', 'white', [], newPartObj);
  }

  const basePhaseKey = resolvePartPhaseKey(newPartObj) as MovableBuilderPhaseKey;
  const hiddenList = ctx.getHiddenBuilderPhases();
  const isPhaseHidden = hiddenList.includes(basePhaseKey);
  const existingCountInPhase = parts.filter(p => resolvePartTabKey(p) === basePhaseKey).length;

  let currentOrder = ctx.getBuilderTabOrder();
  if (!Array.isArray(currentOrder) || currentOrder.length === 0) {
    currentOrder = [...loadMovablePhaseOrder()];
  } else {
    currentOrder = [...currentOrder];
    DEFAULT_MOVABLE_PHASE_KEYS.forEach(k => {
      if (!currentOrder.includes(k)) currentOrder.push(k);
    });
  }
  parts.forEach(p => {
    const tk = resolvePartTabKey(p);
    if (tk !== 'attendance' && isCustomPartTabKey(tk) && !currentOrder.includes(tk)) {
      currentOrder.push(tk);
    }
  });

  let targetTabKey: string = basePhaseKey;

  if (fromPlusMenu) {
    const needsOwnCustomTab = !isPhaseHidden && existingCountInPhase > 0;
    if (needsOwnCustomTab) {
      const customKey = 'part_' + String(newPartObj.id || Date.now());
      newPartObj.builderTabId = customKey;
      newPartObj.builderTabLabel = getSessionPartTypeDisplayLabel(typeVal);
      targetTabKey = customKey;
      const baseIdx = currentOrder.indexOf(basePhaseKey);
      const filtered = currentOrder.filter(k => k !== customKey);
      if (baseIdx >= 0) {
        filtered.splice(baseIdx + 1, 0, customKey);
      } else {
        filtered.push(customKey);
      }
      currentOrder = filtered;
    } else {
      if (isPhaseHidden) {
        ctx.setHiddenBuilderPhases(hiddenList.filter(k => k !== basePhaseKey));
      }
      targetTabKey = basePhaseKey;
    }
  } else {
    if (isPhaseHidden) {
      ctx.setHiddenBuilderPhases(hiddenList.filter(k => k !== basePhaseKey));
    }
  }

  if (typeVal === 'teamtalk' && !newPartObj.builderTabId) {
    parts.unshift(newPartObj);
  } else {
    parts.push(newPartObj);
  }

  ctx.setBuilderTabOrder(currentOrder);
  ctx.setActiveBuilderPhaseTab(targetTabKey);
  ctx.markSessionDirty(true);
  if (typeof ctx.updateEditingSessionUI === 'function') ctx.updateEditingSessionUI();
  ctx.renderSessionParts();
  ctx.showToast('Added ' + (labelMap[typeVal] || 'Session Activity'));
}

export function buildPreviewDemoRosterAndSessions(tName: string, todayStr: string, templateParts: any[], coachName = '') {
  const slug =
    String(tName || 'team')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'team';
  const demoRoster = [
    { id: slug + '_demo_1', teamSlug: slug, name: 'Eli Elliot', positions: ['GK'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 },
    { id: slug + '_demo_2', teamSlug: slug, name: 'Clay Blaser', positions: ['CB'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 },
    { id: slug + '_demo_3', teamSlug: slug, name: 'Graham Ertel', positions: ['WB', 'CB'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 },
    { id: slug + '_demo_4', teamSlug: slug, name: 'Drew Delvin', positions: ['CM'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 },
    { id: slug + '_demo_5', teamSlug: slug, name: 'Kyle Ritzman', positions: ['AM'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 },
    { id: slug + '_demo_6', teamSlug: slug, name: 'JD Crowley', positions: ['ST'], present: true, attendanceStatus: 'present', absenceReason: '', attendanceHistory: [], updatedAt: 0 }
  ];
  return {
    roster: demoRoster,
    sessions: [
      {
        id: slug + '_demo_sess_1',
        isDemoSeed: true,
        updatedAt: 0,
        team: tName,
        title: 'First-Touch Control & Combination Play',
        date: todayStr,
        coach: String(coachName || '').trim() || 'Coach',
        parts: JSON.parse(JSON.stringify(templateParts)),
        attendanceSnapshot: []
      }
    ]
  };
}
