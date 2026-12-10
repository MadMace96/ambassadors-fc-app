import {
  fetchAndCacheDriveFolderIndex,
  getDrillMediaDriveIndex,
  getPrimaryDriveGifUrl,
  matchDriveFileForQuery,
  type DrillMediaDriveIndex
} from '../../core/drillMediaResolver.ts';
import { normalizeMediaStemKey } from '../../shared/utils/media.ts';

let isDriveSyncInFlight = false;

export function linkDrillsAgainstDriveIndex(
  drillLibrary: Array<Record<string, any>>,
  providedIndex?: DrillMediaDriveIndex | null
): {
  updatedExistingCount: number;
  mappedFileIds: Set<string>;
  existingStemKeys: Set<string>;
} {
  const index = providedIndex || getDrillMediaDriveIndex();
  let updatedExistingCount = 0;
  const mappedFileIds = new Set<string>();
  const existingStemKeys = new Set<string>();

  if (!Array.isArray(drillLibrary)) {
    return { updatedExistingCount, mappedFileIds, existingStemKeys };
  }

  drillLibrary.forEach(d => {
    if (!d) return;
    if (d.driveFileId) {
      mappedFileIds.add(String(d.driveFileId).trim());
    }
    const gifStem = normalizeMediaStemKey(d.gifUrl || '');
    const titleStem = normalizeMediaStemKey(d.title || '');
    if (gifStem) existingStemKeys.add(gifStem);
    if (titleStem) existingStemKeys.add(titleStem);

    if (!index || index.files.length === 0) return;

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

      const nextGifUrl = getPrimaryDriveGifUrl(match.id);
      if (
        d.driveFileId !== match.id ||
        d.driveFolderId !== index.folderId ||
        d.driveFileName !== match.name ||
        (!String(d.gifUrl || '').trim() && nextGifUrl)
      ) {
        d.driveFileId = match.id;
        d.driveFolderId = index.folderId;
        d.driveFileName = match.name;
        if (!String(d.gifUrl || '').trim() && nextGifUrl) {
          d.gifUrl = nextGifUrl;
        }
        updatedExistingCount++;
      }
    }
  });

  return { updatedExistingCount, mappedFileIds, existingStemKeys };
}

export async function syncDrillsFromDriveFolderTask(ctx: {
  folderUrlOrId?: string;
  drillLibrary: Array<Record<string, any>>;
  persistCurrentTeamState: () => unknown;
  renderDrillLibrary: () => void;
  renderInBuilderDrillDrawerList: () => void;
  renderSessionParts?: () => void;
  updateWorkspaceBadges: () => void;
}): Promise<DrillMediaDriveIndex | null> {
  if (isDriveSyncInFlight) return null;
  isDriveSyncInFlight = true;
  try {
    const index = await fetchAndCacheDriveFolderIndex(ctx.folderUrlOrId);
    if (!index || index.files.length === 0) {
      ctx.renderDrillLibrary();
      ctx.renderInBuilderDrillDrawerList();
      return index;
    }

    const { updatedExistingCount, mappedFileIds, existingStemKeys } = linkDrillsAgainstDriveIndex(
      ctx.drillLibrary,
      index
    );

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
      const mappedCategory = /warm/i.test(subCat)
        ? 'Warm-Up'
        : /fit|saq|speed|agil/i.test(subCat)
          ? 'Fitness'
          : 'Technical';

      ctx.drillLibrary.push({
        id: 'gd_drill_' + file.id,
        title: file.name
          .replace(/\.[^.]+$/, '')
          .replace(/[-_]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .replace(/\b\w/g, ch => ch.toUpperCase()),
        category: mappedCategory,
        subCategory: subCat || 'Passing',
        duration: 15,
        tags: ['drive-sync', 'gif'].concat(subCat ? [subCat] : []),
        gifUrl: getPrimaryDriveGifUrl(file.id),
        driveFileId: file.id,
        driveFolderId: index.folderId,
        driveFileName: file.name,
        coachingPoints: '• Observe movement timing and body shape\n• Execute crisp 1- and 2-touch combinations',
        notes: 'Synced from Google Drive (' + (subCat ? subCat + '/' : '') + file.name + ')'
      });
      addedCount++;
    });

    if (updatedExistingCount > 0 || addedCount > 0) {
      ctx.persistCurrentTeamState();
    }
    ctx.renderDrillLibrary();
    ctx.renderInBuilderDrillDrawerList();
    if (typeof ctx.renderSessionParts === 'function') {
      ctx.renderSessionParts();
    }
    if (updatedExistingCount > 0 || addedCount > 0) {
      ctx.updateWorkspaceBadges();
    }

    return index;
  } catch {
    return null;
  } finally {
    isDriveSyncInFlight = false;
  }
}
