import {
  fetchAndCacheDriveFolderIndex,
  fetchAndCacheLocalDrillFiles,
  getDrillMediaDriveIndex,
  getLocalDrillMediaFiles,
  getPrimaryDriveGifUrl,
  matchDriveFileForQuery,
  matchLocalMediaFileForQuery,
  uploadDrillMediaFilesToServer,
  type DrillMediaDriveIndex,
  type LocalDrillMediaEntry
} from '../../core/drillMediaResolver.ts';
import { getDriveAccessToken } from '../../core/driveOAuthClient.ts';
import { normalizeMediaStemKey } from '../../shared/utils/media.ts';

let isDriveSyncInFlight = false;
let isLocalMediaSyncInFlight = false;

export interface DrillMediaSyncRuntimeContext {
  folderUrlOrId?: string;
  accessToken?: string;
  drillLibrary: Array<Record<string, any>>;
  persistCurrentTeamState: () => unknown;
  renderDrillLibrary: () => void;
  renderInBuilderDrillDrawerList: () => void;
  renderSessionParts?: () => void;
  updateWorkspaceBadges: () => void;
}

function deriveDrillCategoryFromSubFolder(subCat: string): string {
  if (/warm/i.test(subCat)) return 'Warm-Up';
  if (/fit|saq|speed|agil/i.test(subCat)) return 'Fitness';
  if (/tact|phase|game/i.test(subCat)) return 'Tactical';
  return 'Technical';
}

function formatDrillTitleFromFilename(fileName: string): string {
  return String(fileName || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, ch => ch.toUpperCase());
}

export function applyLocalMediaFilesToDrillLibrary(
  drillLibrary: Array<Record<string, any>>,
  localFiles: LocalDrillMediaEntry[]
): { updatedCount: number; addedCount: number } {
  if (!Array.isArray(localFiles) || localFiles.length === 0) {
    return { updatedCount: 0, addedCount: 0 };
  }

  let updatedCount = 0;
  const matchedUrls = new Set<string>();
  const existingStemKeys = new Set<string>();

  drillLibrary.forEach(d => {
    if (!d) return;
    const gifStem = normalizeMediaStemKey(d.gifUrl || '');
    const driveFileStem = normalizeMediaStemKey(d.driveFileName || '');
    const titleStem = normalizeMediaStemKey(d.title || '');
    if (gifStem) existingStemKeys.add(gifStem);
    if (driveFileStem) existingStemKeys.add(driveFileStem);
    if (titleStem) existingStemKeys.add(titleStem);

    const localMatch = matchLocalMediaFileForQuery({
      rawPath: String(d.gifUrl || ''),
      driveFileId: String(d.driveFileId || ''),
      driveFileName: String(d.driveFileName || ''),
      title: String(d.title || '')
    });

    if (localMatch && localMatch.relativeUrl) {
      matchedUrls.add(localMatch.relativeUrl.toLowerCase());
      const matchStem = normalizeMediaStemKey(localMatch.name);
      if (matchStem) existingStemKeys.add(matchStem);

      if (d.deleted) return;

      const curGif = String(d.gifUrl || '').trim();
      const shouldUpgradeUrl =
        !curGif ||
        /github\.com\/.*\/blob\//i.test(curGif) ||
        /^drills\//i.test(curGif) ||
        /^\/api\/drive-media-proxy/i.test(curGif) ||
        /googleusercontent\.com|drive\.google\.com/i.test(curGif);
      if (shouldUpgradeUrl && curGif !== localMatch.relativeUrl) {
        d.gifUrl = localMatch.relativeUrl;
        updatedCount++;
      }
    }
  });

  let addedCount = 0;
  localFiles.forEach(file => {
    if (!file || !file.name || !file.relativeUrl) return;
    const stem = normalizeMediaStemKey(file.name);
    if (matchedUrls.has(file.relativeUrl.toLowerCase()) || (stem && existingStemKeys.has(stem))) {
      return;
    }
    matchedUrls.add(file.relativeUrl.toLowerCase());
    if (stem) existingStemKeys.add(stem);

    const subCat = String(file.subFolder || '').trim();
    const mappedCategory = deriveDrillCategoryFromSubFolder(subCat);
    drillLibrary.push({
      id: 'local_drill_' + (stem || addedCount + '_' + Date.now()),
      title: formatDrillTitleFromFilename(file.name),
      category: mappedCategory,
      subCategory: subCat || 'Passing',
      duration: 15,
      tags: ['uploaded-gif', 'gif'].concat(subCat ? [subCat] : []),
      gifUrl: file.relativeUrl,
      coachingPoints: '• Observe movement timing and body shape\n• Execute crisp 1- and 2-touch combinations',
      notes: 'Loaded from club drill media (' + (subCat ? subCat + '/' : '') + file.name + ')'
    });
    addedCount++;
  });

  return { updatedCount, addedCount };
}

function reconcileDriveIndexWithDrillLibrary(
  drillLibrary: Array<Record<string, any>>,
  index: DrillMediaDriveIndex | null
): { updatedExistingCount: number; addedCount: number } {
  if (!index || index.files.length === 0) {
    return { updatedExistingCount: 0, addedCount: 0 };
  }

  let updatedExistingCount = 0;
  const mappedFileIds = new Set<string>();
  const existingStemKeys = new Set<string>();

  drillLibrary.forEach(d => {
    if (!d) return;
    if (d.driveFileId) {
      mappedFileIds.add(String(d.driveFileId).trim());
    }
    const gifStem = normalizeMediaStemKey(d.gifUrl || '');
    const driveFileStem = normalizeMediaStemKey(d.driveFileName || '');
    const titleStem = normalizeMediaStemKey(d.title || '');
    if (gifStem) existingStemKeys.add(gifStem);
    if (driveFileStem) existingStemKeys.add(driveFileStem);
    if (titleStem) existingStemKeys.add(titleStem);

    const match = matchDriveFileForQuery({
      rawPath: String(d.gifUrl || ''),
      driveFileId: String(d.driveFileId || ''),
      driveFileName: String(d.driveFileName || ''),
      title: String(d.title || '')
    });

    if (match && match.id) {
      mappedFileIds.add(match.id);
      const matchStem = normalizeMediaStemKey(match.name || '');
      if (matchStem) existingStemKeys.add(matchStem);

      if (d.deleted) return;

      const nextGifUrl = match.localUrl || getPrimaryDriveGifUrl(match.id);
      if (
        d.driveFileId !== match.id ||
        d.driveFolderId !== index.folderId ||
        d.driveFileName !== match.name ||
        (match.localUrl && d.gifUrl !== match.localUrl) ||
        (!d.gifUrl && nextGifUrl)
      ) {
        d.driveFileId = match.id;
        d.driveFolderId = index.folderId;
        d.driveFileName = match.name;
        if (match.localUrl || !String(d.gifUrl || '').trim()) {
          d.gifUrl = nextGifUrl;
        }
        updatedExistingCount++;
      }
    }
  });

  let addedCount = 0;
  index.files.forEach(file => {
    if (!file || !file.id || !file.name) return;
    const stem = normalizeMediaStemKey(file.name);
    if (mappedFileIds.has(file.id) || (stem && existingStemKeys.has(stem))) {
      return;
    }
    mappedFileIds.add(file.id);
    if (stem) existingStemKeys.add(stem);

    const subCat = String(file.subFolder || '').trim();
    const mappedCategory = deriveDrillCategoryFromSubFolder(subCat);

    drillLibrary.push({
      id: 'gd_drill_' + file.id,
      title: formatDrillTitleFromFilename(file.name),
      category: mappedCategory,
      subCategory: subCat || 'Passing',
      duration: 15,
      tags: ['drive-sync', 'gif'].concat(subCat ? [subCat] : []),
      gifUrl: file.localUrl || getPrimaryDriveGifUrl(file.id),
      driveFileId: file.id,
      driveFolderId: index.folderId,
      driveFileName: file.name,
      coachingPoints: '• Observe movement timing and body shape\n• Execute crisp 1- and 2-touch combinations',
      notes: 'Synced from Google Drive (' + (subCat ? subCat + '/' : '') + file.name + ')'
    });
    addedCount++;
  });

  return { updatedExistingCount, addedCount };
}

export function linkDrillsAgainstDriveIndex(
  drillLibrary: Array<Record<string, any>>
): { updatedExistingCount: number; addedCount: number } {
  const localRes = applyLocalMediaFilesToDrillLibrary(drillLibrary, getLocalDrillMediaFiles());
  const driveRes = reconcileDriveIndexWithDrillLibrary(drillLibrary, getDrillMediaDriveIndex());
  return {
    updatedExistingCount: localRes.updatedCount + driveRes.updatedExistingCount + localRes.addedCount + driveRes.addedCount,
    addedCount: localRes.addedCount + driveRes.addedCount
  };
}

export function applyCachedMediaToDrillLibrary(drillLibrary: Array<Record<string, any>>): boolean {
  const stats = linkDrillsAgainstDriveIndex(drillLibrary);
  return stats.updatedExistingCount > 0 || stats.addedCount > 0;
}

export async function syncLocalDrillMediaFilesTask(
  ctx: Omit<DrillMediaSyncRuntimeContext, 'folderUrlOrId' | 'accessToken'>
): Promise<LocalDrillMediaEntry[]> {
  if (isLocalMediaSyncInFlight) return getLocalDrillMediaFiles();
  isLocalMediaSyncInFlight = true;
  try {
    const files = await fetchAndCacheLocalDrillFiles();
    const res = applyLocalMediaFilesToDrillLibrary(ctx.drillLibrary, files);
    if (res.updatedCount > 0 || res.addedCount > 0) {
      ctx.persistCurrentTeamState();
      ctx.renderDrillLibrary();
      ctx.renderInBuilderDrillDrawerList();
      if (typeof ctx.renderSessionParts === 'function') {
        ctx.renderSessionParts();
      }
      ctx.updateWorkspaceBadges();
    }
    return files;
  } catch {
    return getLocalDrillMediaFiles();
  } finally {
    isLocalMediaSyncInFlight = false;
  }
}

export async function uploadAndSyncDrillMediaTask(
  fileList: File[] | FileList,
  ctx: Omit<DrillMediaSyncRuntimeContext, 'folderUrlOrId' | 'accessToken'>
): Promise<{
  ok: boolean;
  saved: LocalDrillMediaEntry[];
  localFiles: LocalDrillMediaEntry[];
  error?: string;
}> {
  const result = await uploadDrillMediaFilesToServer(fileList);
  const res = applyLocalMediaFilesToDrillLibrary(ctx.drillLibrary, result.localFiles);
  if (res.updatedCount > 0 || res.addedCount > 0 || result.ok) {
    ctx.persistCurrentTeamState();
    ctx.renderDrillLibrary();
    ctx.renderInBuilderDrillDrawerList();
    if (typeof ctx.renderSessionParts === 'function') {
      ctx.renderSessionParts();
    }
    ctx.updateWorkspaceBadges();
  }
  return result;
}

export async function syncDrillsFromDriveFolderTask(ctx: DrillMediaSyncRuntimeContext): Promise<DrillMediaDriveIndex | null> {
  if (isDriveSyncInFlight) return null;
  isDriveSyncInFlight = true;
  try {
    const index = await fetchAndCacheDriveFolderIndex(ctx.folderUrlOrId, {
      accessToken: ctx.accessToken || getDriveAccessToken() || undefined
    });
    const localFiles = getLocalDrillMediaFiles();
    const localApplyRes = applyLocalMediaFilesToDrillLibrary(ctx.drillLibrary, localFiles);

    if (!index || (index.files.length === 0 && localFiles.length === 0)) {
      if (localApplyRes.updatedCount > 0 || localApplyRes.addedCount > 0) {
        ctx.persistCurrentTeamState();
        ctx.renderDrillLibrary();
        ctx.renderInBuilderDrillDrawerList();
        if (typeof ctx.renderSessionParts === 'function') {
          ctx.renderSessionParts();
        }
        ctx.updateWorkspaceBadges();
      }
      return index;
    }

    const driveRes = reconcileDriveIndexWithDrillLibrary(ctx.drillLibrary, index);
    if (
      localApplyRes.updatedCount > 0 ||
      localApplyRes.addedCount > 0 ||
      driveRes.updatedExistingCount > 0 ||
      driveRes.addedCount > 0
    ) {
      ctx.persistCurrentTeamState();
      ctx.renderDrillLibrary();
      ctx.renderInBuilderDrillDrawerList();
      if (typeof ctx.renderSessionParts === 'function') {
        ctx.renderSessionParts();
      }
      ctx.updateWorkspaceBadges();
    }

    return index;
  } catch {
    return null;
  } finally {
    isDriveSyncInFlight = false;
  }
}
