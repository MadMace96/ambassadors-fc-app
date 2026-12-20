import { DEFAULT_DRILL_MEDIA_DRIVE_FOLDER_ID, DEFAULT_DRILL_MEDIA_DRIVE_FOLDER_URL } from '../shared/constants.ts';
import { apiAuthFetch, getApiBearerToken } from './apiAuthFetch.ts';
import { clearDriveAccessToken, getDriveAccessToken } from './driveOAuthClient.ts';
import {
  buildDriveInlineImageCandidates, extractGoogleDriveFileId, extractGoogleDriveFolderId, normalizeDriveFolderUrl,
  normalizeMediaFilenameKey, normalizeMediaStemKey, registerDriveMediaLookupResolver, registerLocalMediaLookupResolver, tokenizeMediaKey
} from '../shared/utils/media.ts';
import { idbGet, idbPutBatch } from './idb.ts';

export interface DrillMediaDriveConfig {
  folderUrl: string;
  folderId: string;
  updatedAt: number;
}

export interface DriveMediaFileEntry {
  id: string;
  name: string;
  mimeType: string;
  folderId: string;
  subFolder?: string;
  localUrl?: string;
}

export interface LocalDrillMediaEntry {
  name: string;
  relativePath: string;
  relativeUrl: string;
  subFolder?: string;
  sizeBytes?: number;
}

export interface DrillMediaDriveIndex {
  folderId: string;
  syncedAt: number;
  accessState: 'idle' | 'ok' | 'private' | 'unreachable' | 'invalid' | 'offline';
  errorMessage?: string;
  files: DriveMediaFileEntry[];
}

const DRIVE_CONFIG_LS_KEY = 'afc_drill_media_drive_config';
const DRIVE_INDEX_LS_KEY = 'afc_drill_media_drive_index';
const IDB_CONFIG_META_KEY = 'drill_media_drive_config';
const IDB_INDEX_META_KEY = 'drill_media_drive_index';

let driveConfig: DrillMediaDriveConfig = loadInitialDriveConfig();
let driveIndex: DrillMediaDriveIndex = loadInitialDriveIndex(driveConfig.folderId);
let localMediaFiles: LocalDrillMediaEntry[] = [];

let exactFilenameMap = new Map<string, DriveMediaFileEntry>();
let stemKeyMap = new Map<string, DriveMediaFileEntry>();
let fileIdMap = new Map<string, DriveMediaFileEntry>();
let indexedTokens: Array<{ entry: DriveMediaFileEntry; tokens: string[] }> = [];

let localExactMap = new Map<string, LocalDrillMediaEntry>();
let localStemMap = new Map<string, LocalDrillMediaEntry>();
let localIndexedTokens: Array<{ entry: LocalDrillMediaEntry; tokens: string[] }> = [];
let queryMatchCache = new Map<string, DriveMediaFileEntry | null>();

function loadInitialDriveConfig(): DrillMediaDriveConfig {
  try {
    const raw = JSON.parse(localStorage.getItem(DRIVE_CONFIG_LS_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      const folderId = extractGoogleDriveFolderId(raw.folderId || raw.folderUrl || '');
      if (folderId) {
        return {
          folderUrl: String(raw.folderUrl || '').trim() || normalizeDriveFolderUrl(folderId),
          folderId,
          updatedAt: Number(raw.updatedAt || 0)
        };
      }
    }
  } catch {
    // fallback to default root Drive folder
  }
  return {
    folderUrl: DEFAULT_DRILL_MEDIA_DRIVE_FOLDER_URL,
    folderId: DEFAULT_DRILL_MEDIA_DRIVE_FOLDER_ID,
    updatedAt: 0
  };
}

function loadInitialDriveIndex(expectedFolderId: string): DrillMediaDriveIndex {
  try {
    const raw = JSON.parse(localStorage.getItem(DRIVE_INDEX_LS_KEY) || 'null');
    if (raw && typeof raw === 'object' && Array.isArray(raw.files)) {
      const folderId = String(raw.folderId || expectedFolderId || '');
      if (!expectedFolderId || folderId === expectedFolderId) {
        return {
          folderId,
          syncedAt: Number(raw.syncedAt || 0),
          accessState: raw.accessState || 'idle',
          errorMessage: raw.errorMessage ? String(raw.errorMessage) : '',
          files: raw.files.filter((f: any) => f && f.id && f.name)
        };
      }
    }
  } catch {
    // ignore corrupted local cache
  }
  return {
    folderId: expectedFolderId,
    syncedAt: 0,
    accessState: 'idle',
    errorMessage: '',
    files: []
  };
}

function rebuildDriveLookupMaps(): void {
  exactFilenameMap = new Map();
  stemKeyMap = new Map();
  fileIdMap = new Map();
  indexedTokens = [];
  queryMatchCache.clear();

  for (const entry of driveIndex.files) {
    if (!entry || !entry.id || !entry.name) continue;
    fileIdMap.set(entry.id, entry);
    const exactKey = normalizeMediaFilenameKey(entry.name);
    if (exactKey && !exactFilenameMap.has(exactKey)) {
      exactFilenameMap.set(exactKey, entry);
    }
    const stemKey = normalizeMediaStemKey(entry.name);
    if (stemKey && !stemKeyMap.has(stemKey)) {
      stemKeyMap.set(stemKey, entry);
    }
    const tokens = tokenizeMediaKey(entry.name);
    if (tokens.length > 0) {
      indexedTokens.push({ entry, tokens });
    }
  }
}

function rebuildLocalLookupMaps(): void {
  localExactMap = new Map();
  localStemMap = new Map();
  localIndexedTokens = [];

  for (const entry of localMediaFiles) {
    if (!entry || !entry.name || !entry.relativeUrl) continue;
    const exactKey = normalizeMediaFilenameKey(entry.name);
    if (exactKey && !localExactMap.has(exactKey)) {
      localExactMap.set(exactKey, entry);
    }
    const stemKey = normalizeMediaStemKey(entry.name);
    if (stemKey && !localStemMap.has(stemKey)) {
      localStemMap.set(stemKey, entry);
    }
    const tokens = tokenizeMediaKey(entry.name);
    if (tokens.length > 0) {
      localIndexedTokens.push({ entry, tokens });
    }
  }
}

rebuildDriveLookupMaps();
rebuildLocalLookupMaps();

function findBestTokenMatchInList<T>(
  rawQuery: string,
  candidates: Array<{ entry: T; tokens: string[] }>
): T | null {
  const qTokens = tokenizeMediaKey(rawQuery);
  if (qTokens.length < 2 || candidates.length === 0) return null;
  const qSet = new Set<string>(qTokens);

  let bestEntry: T | null = null;
  let bestScore = 0;
  let tiedBest = false;

  for (const item of candidates) {
    const fSet = new Set<string>(item.tokens);
    let overlap = 0;
    qSet.forEach(t => {
      if (fSet.has(t)) overlap++;
    });
    if (overlap < 2) continue;
    const minLen = Math.min(qSet.size, fSet.size);
    const maxLen = Math.max(qSet.size, fSet.size);
    if (overlap === minLen && overlap / maxLen >= 0.6) {
      const score = overlap / maxLen + overlap * 0.01;
      if (score > bestScore + 0.0001) {
        bestScore = score;
        bestEntry = item.entry;
        tiedBest = false;
      } else if (Math.abs(score - bestScore) <= 0.0001) {
        tiedBest = true;
      }
    }
  }

  return tiedBest ? null : bestEntry;
}

export function matchLocalMediaFileForQuery(query: {
  rawPath?: string;
  driveFileId?: string;
  driveFileName?: string;
  title?: string;
}): LocalDrillMediaEntry | null {
  if (localMediaFiles.length === 0) return null;
  const candidateStrings = [query.driveFileName, query.rawPath, query.title]
    .map(s => String(s || '').trim())
    .filter(Boolean);

  for (const cand of candidateStrings) {
    const exactKey = normalizeMediaFilenameKey(cand);
    if (exactKey && localExactMap.has(exactKey)) {
      return localExactMap.get(exactKey)!;
    }
    if (exactKey && !/\.(gif|png|jpg|jpeg|webp)$/i.test(exactKey)) {
      const withGif = exactKey + '.gif';
      if (localExactMap.has(withGif)) {
        return localExactMap.get(withGif)!;
      }
    }
  }

  for (const cand of candidateStrings) {
    const stem = normalizeMediaStemKey(cand);
    if (stem && localStemMap.has(stem)) {
      return localStemMap.get(stem)!;
    }
  }

  for (const cand of candidateStrings) {
    const tokHit = findBestTokenMatchInList(cand, localIndexedTokens);
    if (tokHit) return tokHit;
  }

  return null;
}

export function matchDriveFileForQuery(query: {
  rawPath?: string;
  driveFileId?: string;
  driveFileName?: string;
  title?: string;
}): DriveMediaFileEntry | null {
  const explicitId = extractGoogleDriveFileId(query.driveFileId || '');
  if (explicitId) {
    return (
      fileIdMap.get(explicitId) || {
        id: explicitId,
        name: query.driveFileName || query.title || explicitId,
        mimeType: 'image/gif',
        folderId: driveConfig.folderId
      }
    );
  }

  const rawPath = String(query.rawPath || '').trim();
  const pathId = extractGoogleDriveFileId(rawPath);
  if (pathId) {
    return (
      fileIdMap.get(pathId) || {
        id: pathId,
        name: query.driveFileName || query.title || pathId,
        mimeType: 'image/gif',
        folderId: driveConfig.folderId
      }
    );
  }

  if (driveIndex.files.length === 0) {
    return null;
  }

  const cacheKey = (query.driveFileName || '') + '\0' + rawPath + '\0' + (query.title || '');
  if (queryMatchCache.has(cacheKey)) {
    return queryMatchCache.get(cacheKey) || null;
  }

  const candidateStrings = [query.driveFileName, rawPath, query.title]
    .map(s => String(s || '').trim())
    .filter(Boolean);

  let matched: DriveMediaFileEntry | null = null;

  for (const cand of candidateStrings) {
    const exactKey = normalizeMediaFilenameKey(cand);
    if (exactKey && exactFilenameMap.has(exactKey)) {
      matched = exactFilenameMap.get(exactKey)!;
      break;
    }
    if (exactKey && !/\.(gif|png|jpg|jpeg|webp)$/i.test(exactKey)) {
      const withGif = exactKey + '.gif';
      if (exactFilenameMap.has(withGif)) {
        matched = exactFilenameMap.get(withGif)!;
        break;
      }
    }
  }

  if (!matched) {
    for (const cand of candidateStrings) {
      const stem = normalizeMediaStemKey(cand);
      if (stem && stemKeyMap.has(stem)) {
        matched = stemKeyMap.get(stem)!;
        break;
      }
    }
  }

  if (!matched) {
    for (const cand of candidateStrings) {
      const tokHit = findBestTokenMatchInList(cand, indexedTokens);
      if (tokHit) {
        matched = tokHit;
        break;
      }
    }
  }

  if (queryMatchCache.size < 1500) {
    queryMatchCache.set(cacheKey, matched);
  }
  return matched;
}

registerDriveMediaLookupResolver(query => {
  const hit = matchDriveFileForQuery(query);
  return hit ? { id: hit.id, name: hit.name, folderId: hit.folderId } : null;
});

registerLocalMediaLookupResolver(query => {
  const hit = matchLocalMediaFileForQuery(query);
  return hit ? { relativeUrl: hit.relativeUrl, name: hit.name } : null;
});

export function setLocalDrillMediaFilesSnapshot(files: LocalDrillMediaEntry[]): void {
  localMediaFiles = Array.isArray(files)
    ? files.filter(f => f && f.name && f.relativeUrl)
    : [];
  rebuildLocalLookupMaps();
}

export function getLocalDrillMediaFiles(): LocalDrillMediaEntry[] {
  return localMediaFiles.map(f => ({ ...f }));
}

export function getDrillMediaDriveConfig(): DrillMediaDriveConfig {
  return { ...driveConfig };
}

export function getDrillMediaDriveIndex(): DrillMediaDriveIndex {
  return {
    ...driveIndex,
    files: driveIndex.files.map(f => ({ ...f }))
  };
}

function mirrorDriveConfigLocally(): void {
  try {
    localStorage.setItem(DRIVE_CONFIG_LS_KEY, JSON.stringify(driveConfig));
  } catch {
    // ignore quota errors
  }
}

function mirrorDriveIndexLocally(): void {
  try {
    localStorage.setItem(DRIVE_INDEX_LS_KEY, JSON.stringify(driveIndex));
  } catch {
    // ignore quota errors
  }
}

export async function persistDrillMediaStateToIndexedDB(): Promise<void> {
  await idbPutBatch(
    'app_meta',
    [
      { key: IDB_CONFIG_META_KEY, ...driveConfig },
      { key: IDB_INDEX_META_KEY, ...driveIndex }
    ],
    false
  );
}

export async function hydrateDrillMediaResolverFromIdb(): Promise<void> {
  try {
    const [cfgRec, idxRec] = await Promise.all([
      idbGet<any>('app_meta', IDB_CONFIG_META_KEY),
      idbGet<any>('app_meta', IDB_INDEX_META_KEY)
    ]);
    if (cfgRec && typeof cfgRec === 'object') {
      const fid = extractGoogleDriveFolderId(cfgRec.folderId || cfgRec.folderUrl || '');
      if (fid && Number(cfgRec.updatedAt || 0) >= Number(driveConfig.updatedAt || 0)) {
        driveConfig = {
          folderUrl: String(cfgRec.folderUrl || '').trim() || normalizeDriveFolderUrl(fid),
          folderId: fid,
          updatedAt: Number(cfgRec.updatedAt || 0)
        };
        mirrorDriveConfigLocally();
      }
    }
    if (idxRec && typeof idxRec === 'object' && Array.isArray(idxRec.files)) {
      const idxFolderId = String(idxRec.folderId || '');
      if (
        idxFolderId === driveConfig.folderId &&
        Number(idxRec.syncedAt || 0) >= Number(driveIndex.syncedAt || 0)
      ) {
        driveIndex = {
          folderId: idxFolderId,
          syncedAt: Number(idxRec.syncedAt || 0),
          accessState: idxRec.accessState || 'idle',
          errorMessage: idxRec.errorMessage ? String(idxRec.errorMessage) : '',
          files: idxRec.files.filter((f: any) => f && f.id && f.name)
        };
        rebuildDriveLookupMaps();
        mirrorDriveIndexLocally();
      }
    }
  } catch {
    // ignore IDB read failures
  }
}

export function setDrillMediaDriveFolderUrl(
  rawUrlOrId: unknown,
  options: { updatedAt?: number; persistIdb?: boolean } = {}
): { ok: boolean; config: DrillMediaDriveConfig; error?: string } {
  const clean = String(rawUrlOrId || '').trim();
  const folderId = extractGoogleDriveFolderId(clean);
  if (!folderId) {
    return {
      ok: false,
      config: getDrillMediaDriveConfig(),
      error: 'Enter a valid Google Drive folder URL (https://drive.google.com/drive/folders/...) or folder ID.'
    };
  }
  const canonicalUrl = /^https?:\/\//i.test(clean) ? clean : normalizeDriveFolderUrl(folderId);
  const changedFolder = driveConfig.folderId !== folderId;
  driveConfig = {
    folderUrl: canonicalUrl,
    folderId,
    updatedAt: Number(options.updatedAt || Date.now())
  };
  mirrorDriveConfigLocally();
  if (changedFolder) {
    driveIndex = {
      folderId,
      syncedAt: 0,
      accessState: 'idle',
      errorMessage: '',
      files: []
    };
    rebuildDriveLookupMaps();
    mirrorDriveIndexLocally();
  }
  if (options.persistIdb !== false) {
    void persistDrillMediaStateToIndexedDB();
  }
  return { ok: true, config: getDrillMediaDriveConfig() };
}

export function setDrillMediaDriveIndexSnapshot(nextIndex: DrillMediaDriveIndex, persistIdb = true): void {
  driveIndex = {
    folderId: String(nextIndex.folderId || driveConfig.folderId),
    syncedAt: Number(nextIndex.syncedAt || Date.now()),
    accessState: nextIndex.accessState || 'ok',
    errorMessage: nextIndex.errorMessage ? String(nextIndex.errorMessage) : '',
    files: Array.isArray(nextIndex.files) ? nextIndex.files.filter(f => f && f.id && f.name) : []
  };
  rebuildDriveLookupMaps();
  mirrorDriveIndexLocally();
  if (persistIdb) {
    void persistDrillMediaStateToIndexedDB();
  }
}

export async function fetchAndCacheLocalDrillFiles(): Promise<LocalDrillMediaEntry[]> {
  try {
    if (!(await getApiBearerToken())) return getLocalDrillMediaFiles();
    const resp = await apiAuthFetch('/api/local-drill-files', { cache: 'no-store' });
    if (!resp.ok) return getLocalDrillMediaFiles();
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) return getLocalDrillMediaFiles();
    const payload = await resp.json();
    if (payload && payload.ok && Array.isArray(payload.files)) {
      setLocalDrillMediaFilesSnapshot(payload.files);
    }
  } catch {
    // offline or unavailable
  }
  return getLocalDrillMediaFiles();
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf('base64,');
      resolve(idx >= 0 ? result.slice(idx + 7) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file: ' + file.name));
    reader.readAsDataURL(file);
  });
}

export async function uploadDrillMediaFilesToServer(fileList: File[] | FileList): Promise<{
  ok: boolean;
  saved: LocalDrillMediaEntry[];
  localFiles: LocalDrillMediaEntry[];
  error?: string;
}> {
  const inputFiles = Array.from(fileList || []).filter(
    f => f && /\.(zip|gif|png|jpg|jpeg|webp)$/i.test(f.name) && !f.name.startsWith('.')
  );
  if (inputFiles.length === 0) {
    return {
      ok: false,
      saved: [],
      localFiles: getLocalDrillMediaFiles(),
      error: 'Select a .zip archive or .gif / image drill files.'
    };
  }

  const savedAccum: LocalDrillMediaEntry[] = [];
  const batchSize = 18;
  for (let i = 0; i < inputFiles.length; i += batchSize) {
    const slice = inputFiles.slice(i, i + batchSize);
    const encoded = await Promise.all(
      slice.map(async f => ({
        name: f.name,
        relativePath: (f as unknown as { webkitRelativePath?: string }).webkitRelativePath || f.name,
        base64: await readFileAsBase64(f)
      }))
    );
    const resp = await apiAuthFetch('/api/upload-drill-media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: encoded })
    });
    const payload = await resp.json().catch(() => null);
    if (!resp.ok || !payload) {
      return {
        ok: false,
        saved: savedAccum,
        localFiles: getLocalDrillMediaFiles(),
        error: (payload && payload.error) || 'Upload failed (' + resp.status + ').'
      };
    }
    if (Array.isArray(payload.saved)) {
      savedAccum.push(...payload.saved);
    }
    if (Array.isArray(payload.localFiles)) {
      setLocalDrillMediaFilesSnapshot(payload.localFiles);
    }
  }

  const latestLocal = await fetchAndCacheLocalDrillFiles();
  return {
    ok: savedAccum.length > 0,
    saved: savedAccum,
    localFiles: latestLocal,
    ...(savedAccum.length === 0 ? { error: 'No valid GIF or image files were extracted from your selection.' } : {})
  };
}

export async function fetchAndCacheDriveFolderIndex(
  overrideUrlOrId?: string,
  options?: { accessToken?: string }
): Promise<DrillMediaDriveIndex> {
  if (overrideUrlOrId) {
    setDrillMediaDriveFolderUrl(overrideUrlOrId);
  }
  const activeCfg = getDrillMediaDriveConfig();
  if (!activeCfg.folderId) {
    const invalidState: DrillMediaDriveIndex = {
      folderId: '',
      syncedAt: Date.now(),
      accessState: 'invalid',
      errorMessage: 'No valid Google Drive folder ID configured.',
      files: []
    };
    setDrillMediaDriveIndexSnapshot(invalidState, false);
    return invalidState;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return getDrillMediaDriveIndex();
  }

  try {
    const endpoint =
      '/api/drive-folder-files?folderId=' +
      encodeURIComponent(activeCfg.folderId) +
      '&folderUrl=' +
      encodeURIComponent(activeCfg.folderUrl);
    const token = options?.accessToken || getDriveAccessToken();
    const firebaseToken = await getApiBearerToken();
    if (!firebaseToken) return getDrillMediaDriveIndex();
    const headers: Record<string, string> = { 'X-Firebase-Id-Token': firebaseToken };
    if (token) {
      headers.Authorization = 'Bearer ' + token;
    }
    const resp = await fetch(endpoint, { cache: 'no-store', headers });
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || !ct.includes('application/json')) {
      if (resp.status === 401 && token) clearDriveAccessToken();
      const failState: DrillMediaDriveIndex = {
        folderId: activeCfg.folderId,
        syncedAt: Date.now(),
        accessState: 'unreachable',
        errorMessage: 'Drive folder index endpoint unavailable right now.',
        files: driveIndex.folderId === activeCfg.folderId ? driveIndex.files : []
      };
      setDrillMediaDriveIndexSnapshot(failState, true);
      return failState;
    }

    const payload = await resp.json();
    if (Array.isArray(payload && payload.localFiles)) {
      setLocalDrillMediaFilesSnapshot(payload.localFiles);
    }
    const incomingFiles: DriveMediaFileEntry[] = Array.isArray(payload && payload.files)
      ? payload.files
          .filter((f: any) => f && f.id && f.name)
          .map((f: any) => ({
            id: String(f.id).trim(),
            name: String(f.name).trim(),
            mimeType: String(f.mimeType || 'image/gif').trim(),
            folderId: String(f.folderId || activeCfg.folderId).trim(),
            ...(f.subFolder ? { subFolder: String(f.subFolder).trim() } : {}),
            ...(f.localUrl ? { localUrl: String(f.localUrl).trim() } : {})
          }))
      : [];

    const ok = Boolean(payload && payload.ok);
    const accessState = (payload && payload.accessState) || (ok ? 'ok' : 'unreachable');
    const preservedFiles =
      incomingFiles.length > 0
        ? incomingFiles
        : ok
          ? []
          : driveIndex.folderId === activeCfg.folderId
            ? driveIndex.files
            : [];

    const nextIdx: DrillMediaDriveIndex = {
      folderId: activeCfg.folderId,
      syncedAt: Date.now(),
      accessState,
      errorMessage: payload && payload.error ? String(payload.error) : '',
      files: preservedFiles
    };
    setDrillMediaDriveIndexSnapshot(nextIdx, true);
    return getDrillMediaDriveIndex();
  } catch {
    const errState: DrillMediaDriveIndex = {
      folderId: activeCfg.folderId,
      syncedAt: Date.now(),
      accessState: 'unreachable',
      errorMessage: 'Unable to reach Google Drive right now; using cached offline mappings if available.',
      files: driveIndex.folderId === activeCfg.folderId ? driveIndex.files : []
    };
    setDrillMediaDriveIndexSnapshot(errState, false);
    return errState;
  }
}

export function getPrimaryDriveGifUrl(fileId: string): string {
  const candidates = buildDriveInlineImageCandidates(fileId);
  return candidates[0] || '';
}
