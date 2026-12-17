import type { SessionEditorPresence, SessionPart, SessionRecord } from '../shared/contracts.ts';
import { fastClone } from './perf.ts';

export interface SessionActorMeta {
  userId: string;
  displayName: string;
  deviceId: string;
}

export interface ReconcileSessionResult {
  outcome: 'clean' | 'auto_merged' | 'conflict';
  mergedSession?: SessionRecord & Record<string, any>;
  mergedSections?: string[];
  conflicts?: string[];
  localSession?: SessionRecord & Record<string, any>;
  remoteSession?: SessionRecord & Record<string, any>;
}

const DEVICE_STORAGE_KEY = 'afc_client_device_id_v1';
const TAB_STORAGE_KEY = 'afc_client_tab_id_v1';
let inMemoryDeviceId = '';

export function getClientDeviceId(): string {
  if (inMemoryDeviceId) return inMemoryDeviceId;
  let browserId = '';
  let tabId = '';
  try {
    browserId = localStorage.getItem(DEVICE_STORAGE_KEY) || '';
    if (!browserId) {
      browserId = 'dev_' + Math.random().toString(36).slice(2, 8);
      localStorage.setItem(DEVICE_STORAGE_KEY, browserId);
    }
  } catch {
    browserId = 'dev_mem';
  }
  try {
    tabId = sessionStorage.getItem(TAB_STORAGE_KEY) || '';
    if (!tabId) {
      tabId = 't_' + Math.random().toString(36).slice(2, 6);
      sessionStorage.setItem(TAB_STORAGE_KEY, tabId);
    }
  } catch {
    tabId = 't_mem';
  }
  inMemoryDeviceId = browserId + ':' + tabId;
  return inMemoryDeviceId;
}

export function getSessionActorMeta(user?: Record<string, any> | null): SessionActorMeta {
  const email = String((user && user.email) || '').trim().toLowerCase();
  const displayName = String((user && (user.displayName || user.name)) || (email ? email.split('@')[0] : 'Coach')).trim();
  return {
    userId: email || displayName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'coach',
    displayName: displayName || 'Coach',
    deviceId: getClientDeviceId()
  };
}

export function createClientMutationId(prefix = 'mut'): string {
  return prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
}

export function normalizeMutationMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  const entries = Object.entries(raw as Record<string, unknown>)
    .map(([k, v]) => [String(k || '').trim(), Number(v || 0)] as [string, number])
    .filter(([k, ts]) => Boolean(k) && ts > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 160);
  entries.forEach(([k, ts]) => {
    out[k] = ts;
  });
  return out;
}

export function unionMutationMaps(a: unknown, b: unknown): Record<string, number> {
  const merged = Object.assign({}, normalizeMutationMap(a));
  const mapB = normalizeMutationMap(b);
  Object.keys(mapB).forEach(k => {
    if (!merged[k] || mapB[k] > merged[k]) merged[k] = mapB[k];
  });
  return normalizeMutationMap(merged);
}

export function recordAppliedMutationId(
  map: Record<string, number> | undefined,
  mutationId: string | undefined,
  ts = Date.now()
): Record<string, number> {
  const target = map && typeof map === 'object' ? map : {};
  if (!mutationId) return target;
  target[mutationId] = ts;
  const keys = Object.keys(target);
  if (keys.length > 160) {
    keys
      .sort((a, b) => Number(target[b] || 0) - Number(target[a] || 0))
      .slice(160)
      .forEach(oldKey => {
        delete target[oldKey];
      });
  }
  return target;
}

export function stampSessionPartEdited(part: SessionPart | null | undefined, actor: SessionActorMeta, nowTs = Date.now()): void {
  if (!part || typeof part !== 'object') return;
  if (!part.id) {
    part.id = 'part_' + nowTs + '_' + Math.random().toString(36).slice(2, 6);
  }
  part.version = Math.max(1, Number(part.version || 0) + 1);
  part.lastEditedByUserId = actor.userId;
  part.lastEditedByDeviceId = actor.deviceId;
  part.lastEditedAt = nowTs;
  part.updatedAt = nowTs;
}

export function normalizeSessionPartsWithOrder(
  parts: Array<SessionPart & Record<string, any>>,
  actor?: SessionActorMeta,
  nowTs = Date.now()
): SessionPart[] {
  const list = Array.isArray(parts) ? parts : [];
  return list
    .filter(p => p && typeof p === 'object')
    .map((raw, idx) => {
      const p = fastClone(raw);
      if (!p.id) p.id = 'part_' + nowTs + '_' + idx + '_' + Math.random().toString(36).slice(2, 5);
      p.position = idx;
      p.sortOrder = idx;
      p.version = Math.max(1, Number(p.version || 1));
      if (actor) {
        if (!p.lastEditedByUserId) p.lastEditedByUserId = actor.userId;
        if (!p.lastEditedByDeviceId) p.lastEditedByDeviceId = actor.deviceId;
      }
      if (!p.lastEditedAt) p.lastEditedAt = Number(p.updatedAt || nowTs);
      if (!p.updatedAt) p.updatedAt = Number(p.lastEditedAt || nowTs);
      return p;
    });
}

export function pruneStaleEditors(editors: unknown, nowTs = Date.now(), ttlMs = 75000): SessionEditorPresence[] {
  if (!Array.isArray(editors)) return [];
  const byDev = new Map<string, SessionEditorPresence>();
  editors.forEach((raw: any) => {
    if (!raw || typeof raw !== 'object') return;
    const deviceId = String(raw.deviceId || '').trim();
    const lastHeartbeatAt = Number(raw.lastHeartbeatAt || 0);
    if (!deviceId || !lastHeartbeatAt || nowTs - lastHeartbeatAt > ttlMs) return;
    const prev = byDev.get(deviceId);
    if (!prev || lastHeartbeatAt > prev.lastHeartbeatAt) {
      byDev.set(deviceId, {
        userId: String(raw.userId || '').trim(),
        deviceId,
        displayName: String(raw.displayName || 'Coach').trim(),
        lastHeartbeatAt
      });
    }
  });
  return Array.from(byDev.values());
}

export function upsertActiveEditorHeartbeat(
  editors: unknown,
  actor: SessionActorMeta,
  nowTs = Date.now()
): SessionEditorPresence[] {
  const active = pruneStaleEditors(editors, nowTs).filter(e => e.deviceId !== actor.deviceId);
  active.push({
    userId: actor.userId,
    deviceId: actor.deviceId,
    displayName: actor.displayName,
    lastHeartbeatAt: nowTs
  });
  return active;
}

export function removeActiveEditorHeartbeat(editors: unknown, deviceId: string, nowTs = Date.now()): SessionEditorPresence[] {
  return pruneStaleEditors(editors, nowTs).filter(e => e.deviceId !== deviceId);
}

export function getOtherActiveEditors(editors: unknown, myDeviceId: string, nowTs = Date.now()): SessionEditorPresence[] {
  return pruneStaleEditors(editors, nowTs).filter(e => e.deviceId !== myDeviceId);
}

function stablePartSignature(raw: Record<string, any> | null | undefined): string {
  if (!raw || typeof raw !== 'object') return 'null';
  const clone = fastClone(raw);
  delete clone.position;
  delete clone.sortOrder;
  delete clone.version;
  delete clone.lastEditedByUserId;
  delete clone.lastEditedByDeviceId;
  delete clone.lastEditedAt;
  delete clone.updatedAt;
  return JSON.stringify(clone);
}

function stableValSig(val: unknown): string {
  return JSON.stringify(val ?? null);
}

export function reconcileSessionEdits(
  baseInput: (SessionRecord & Record<string, any>) | null | undefined,
  localInput: SessionRecord & Record<string, any>,
  remoteInput: (SessionRecord & Record<string, any>) | null | undefined,
  actor: SessionActorMeta
): ReconcileSessionResult {
  if (!remoteInput || !baseInput) return { outcome: 'clean' };
  const baseVer = Number(baseInput.version || 0);
  const remoteVer = Number(remoteInput.version || 0);
  const baseTs = Number(baseInput.updatedAt || 0);
  const remoteTs = Number(remoteInput.updatedAt || 0);
  if (remoteVer <= baseVer && remoteTs <= baseTs) {
    return { outcome: 'clean' };
  }
  if (
    remoteInput.clientMutationId &&
    localInput.clientMutationId &&
    remoteInput.clientMutationId === localInput.clientMutationId
  ) {
    return { outcome: 'clean' };
  }

  const base = fastClone(baseInput);
  const local = fastClone(localInput);
  const remote = fastClone(remoteInput);
  const merged = fastClone(local);
  const conflicts: string[] = [];
  const mergedSections: string[] = [];

  const metaFields: Array<{ key: keyof SessionRecord; label: string }> = [
    { key: 'title', label: 'Title' },
    { key: 'date', label: 'Date' },
    { key: 'time', label: 'Time' },
    { key: 'coach', label: 'Coach' }
  ];
  metaFields.forEach(({ key, label }) => {
    const bVal = String((base as any)[key] || '').trim();
    const lVal = String((local as any)[key] || '').trim();
    const rVal = String((remote as any)[key] || '').trim();
    const lChanged = lVal !== bVal;
    const rChanged = rVal !== bVal;
    if (lChanged && rChanged && lVal !== rVal) {
      conflicts.push(label);
    } else if (rChanged && !lChanged) {
      (merged as any)[key] = (remote as any)[key];
      mergedSections.push(label);
    }
  });

  const attBase = stableValSig(base.attendanceSnapshot || []);
  const attLocal = stableValSig(local.attendanceSnapshot || []);
  const attRemote = stableValSig(remote.attendanceSnapshot || []);
  if (attLocal !== attBase && attRemote !== attBase && attLocal !== attRemote) {
    conflicts.push('Attendance');
  } else if (attRemote !== attBase && attLocal === attBase) {
    merged.attendanceSnapshot = fastClone(remote.attendanceSnapshot || []);
    mergedSections.push('Attendance');
  }

  const layoutBase = stableValSig({ h: base.hiddenPhaseTabs || [], o: base.tabOrder || [] });
  const layoutLocal = stableValSig({ h: local.hiddenPhaseTabs || [], o: local.tabOrder || [] });
  const layoutRemote = stableValSig({ h: remote.hiddenPhaseTabs || [], o: remote.tabOrder || [] });
  if (layoutLocal !== layoutBase && layoutRemote !== layoutBase && layoutLocal !== layoutRemote) {
    conflicts.push('Phase Layout');
  } else if (layoutRemote !== layoutBase && layoutLocal === layoutBase) {
    merged.hiddenPhaseTabs = fastClone(remote.hiddenPhaseTabs || []);
    merged.tabOrder = fastClone(remote.tabOrder || []);
    mergedSections.push('Phase Layout');
  }

  const baseParts: any[] = Array.isArray(base.parts) ? base.parts : [];
  const localParts: any[] = Array.isArray(local.parts) ? local.parts : [];
  const remoteParts: any[] = Array.isArray(remote.parts) ? remote.parts : [];
  const baseById = new Map<string, any>();
  const localById = new Map<string, any>();
  const remoteById = new Map<string, any>();
  baseParts.forEach((p, i) => baseById.set(String(p?.id || 'idx_' + i), p));
  localParts.forEach((p, i) => localById.set(String(p?.id || 'idx_' + i), p));
  remoteParts.forEach((p, i) => remoteById.set(String(p?.id || 'idx_' + i), p));

  const sharedBaseOrder = baseParts.map((p, i) => String(p?.id || 'idx_' + i));
  const localSharedOrder = localParts.map((p, i) => String(p?.id || 'idx_' + i)).filter(id => baseById.has(id));
  const remoteSharedOrder = remoteParts.map((p, i) => String(p?.id || 'idx_' + i)).filter(id => baseById.has(id));
  const baseSharedFiltered = sharedBaseOrder.filter(id => localById.has(id) && remoteById.has(id));
  const localOrderChanged = JSON.stringify(localSharedOrder) !== JSON.stringify(baseSharedFiltered);
  const remoteOrderChanged = JSON.stringify(remoteSharedOrder) !== JSON.stringify(baseSharedFiltered);
  if (localOrderChanged && remoteOrderChanged && JSON.stringify(localSharedOrder) !== JSON.stringify(remoteSharedOrder)) {
    conflicts.push('Activity Order');
  }

  const orderedIds: string[] = [];
  const primaryList = remoteOrderChanged && !localOrderChanged ? remoteParts : localParts;
  primaryList.forEach((p, i) => {
    const id = String(p?.id || 'idx_' + i);
    if (!orderedIds.includes(id)) orderedIds.push(id);
  });
  remoteParts.forEach((p, i) => {
    const id = String(p?.id || 'idx_' + i);
    if (!orderedIds.includes(id) && !baseById.has(id)) orderedIds.push(id);
  });

  const mergedParts: any[] = [];
  orderedIds.forEach(id => {
    const b = baseById.get(id);
    const l = localById.get(id);
    const r = remoteById.get(id);
    if (l && r) {
      const bSig = stablePartSignature(b);
      const lSig = stablePartSignature(l);
      const rSig = stablePartSignature(r);
      if (lSig !== bSig && rSig !== bSig && lSig !== rSig) {
        conflicts.push(String(l.title || r.title || 'Activity Block'));
      } else if (rSig !== bSig && lSig === bSig) {
        mergedParts.push(fastClone(r));
        mergedSections.push(String(r.title || 'Activity Block'));
      } else {
        mergedParts.push(fastClone(l));
      }
    } else if (l && !r) {
      if (b && stablePartSignature(l) !== stablePartSignature(b)) {
        conflicts.push(String(l.title || 'Deleted Block'));
      } else if (!b) {
        mergedParts.push(fastClone(l));
      }
    } else if (!l && r) {
      if (b && stablePartSignature(r) !== stablePartSignature(b)) {
        conflicts.push(String(r.title || 'Deleted Block'));
      } else if (!b) {
        mergedParts.push(fastClone(r));
        mergedSections.push(String(r.title || 'Added Activity'));
      }
    }
  });

  if (conflicts.length > 0) {
    return {
      outcome: 'conflict',
      conflicts: Array.from(new Set(conflicts)),
      localSession: local,
      remoteSession: remote
    };
  }

  const nowTs = Date.now();
  const nextVer = Math.max(baseVer, remoteVer, Number(local.version || 0)) + 1;
  merged.parts = normalizeSessionPartsWithOrder(mergedParts, actor, nowTs);
  merged.version = nextVer;
  merged.updatedAt = Math.max(nowTs, remoteTs + 1);
  merged.lastEditedAt = nowTs;
  merged.lastEditedByUserId = actor.userId;
  merged.lastEditedByDeviceId = actor.deviceId;
  merged.clientMutationId = createClientMutationId('merge');
  merged.isPlaceholder = merged.parts.length === 0;
  return {
    outcome: 'auto_merged',
    mergedSession: merged,
    mergedSections: Array.from(new Set(mergedSections))
  };
}
