import {
  extractGoogleDriveFileId,
  extractVimeoMeta,
  extractYouTubeMeta,
  getDrillVideoUrl,
  isDirectVideoFile
} from '../../shared/utils/media.ts';
import { sortDrillsByOrder } from './drillOrdering.ts';
import { hasVisibleDrillContent, isBroadSubCategoryHeading } from './drillMediaHelpers.ts';

function isBareImageFilename(raw: string): boolean {
  const s = String(raw || '').trim();
  return Boolean(s && /\.(gif|png|jpe?g|webp)(\?.*)?$/i.test(s) && !/^https?:\/\//i.test(s));
}

function isMediaReferenceValue(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s) return false;
  return Boolean(
    /^(https?:\/\/|drills\/)/i.test(s) ||
      isBareImageFilename(s) ||
      extractGoogleDriveFileId(s)
  );
}

export function parseCsvMatrixRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cur.trim());
        cur = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cur.trim());
        rows.push(row);
        row = [];
        cur = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cur.trim());
        rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur.trim());
    rows.push(row);
  }
  return rows;
}

export function formatTabCategoryLabel(rawTab: string, rawCellCat: string): string {
  const clean = String(rawTab || rawCellCat || '').trim();
  if (!clean || /^sheet\d+$/i.test(clean)) return 'Technical';
  if (/^warm/i.test(clean)) return 'Warm-Up';
  if (/^tech/i.test(clean)) return 'Technical';
  if (/^fit/i.test(clean)) return 'Fitness';
  return clean;
}

export function ingestDrillMatrix(
  matrix: string[][],
  tabCategoryLabel: string,
  sheetDrills: Array<Record<string, any>>,
  seenRecords: Set<string>
): void {
  if (!Array.isArray(matrix) || !matrix.length) return;
  let headerMap: {
    titleIdx: number;
    catIdx: number;
    subCatIdx: number;
    durIdx: number;
    gifIdx: number;
    vidIdx: number;
    tagsIdx: number;
    cpIdx: number;
    notesIdx: number;
  } | null = null;
  let currentSubCategory = '';
  let currentSectionTag = '';

  matrix.forEach((vals, rIdx) => {
    if (!vals || !vals.some(Boolean)) return;
    const lower = vals.map(v => String(v || '').toLowerCase().trim());

    if (
      !headerMap &&
      rIdx <= 2 &&
      lower.some(
        h =>
          h === 'title' ||
          h === 'drill' ||
          h === 'name' ||
          h === 'gif_url' ||
          h === 'url' ||
          h === 'link' ||
          h === 'file' ||
          h === 'filename'
      )
    ) {
      headerMap = {
        titleIdx: lower.findIndex(h => h.includes('title') || h === 'drill' || h === 'name'),
        catIdx: lower.findIndex(h => /^cat/.test(h)),
        subCatIdx: lower.findIndex(h => h.includes('sub')),
        durIdx: lower.findIndex(h => h.includes('dur') || h.includes('min') || h.includes('time')),
        gifIdx: lower.findIndex(
          h =>
            h.includes('gif') ||
            h.includes('diagram') ||
            h.includes('image') ||
            h.includes('drive') ||
            h === 'file' ||
            h === 'filename' ||
            h === 'url' ||
            h === 'link'
        ),
        vidIdx: lower.findIndex(h => h.includes('video') || h.includes('youtube') || h.includes('vimeo')),
        tagsIdx: lower.findIndex(h => h.includes('tag')),
        cpIdx: lower.findIndex(h => h.includes('coach') || h.includes('point')),
        notesIdx: lower.findIndex(h => h.includes('note') || h.includes('setup') || h.includes('desc'))
      };
      return;
    }

    let titleVal = String(headerMap && headerMap.titleIdx >= 0 ? vals[headerMap.titleIdx] || '' : vals[0] || '').trim();
    const rawCat = String(headerMap && headerMap.catIdx >= 0 ? vals[headerMap.catIdx] || '' : '').trim();
    const explicitSubCat = String(headerMap && headerMap.subCatIdx >= 0 ? vals[headerMap.subCatIdx] || '' : '').trim();
    const rawDur = String(headerMap && headerMap.durIdx >= 0 ? vals[headerMap.durIdx] || '' : '15').trim();
    let rawMedia = String(headerMap && headerMap.gifIdx >= 0 ? vals[headerMap.gifIdx] || '' : vals[1] || '').trim();
    let rawVid = String(headerMap && headerMap.vidIdx >= 0 ? vals[headerMap.vidIdx] || '' : '').trim();
    const rawTags = String(headerMap && headerMap.tagsIdx >= 0 ? vals[headerMap.tagsIdx] || '' : '').trim();
    const rawCp = String(headerMap && headerMap.cpIdx >= 0 ? vals[headerMap.cpIdx] || '' : '').trim();
    const rawNotes = String(headerMap && headerMap.notesIdx >= 0 ? vals[headerMap.notesIdx] || '' : '').trim();

    if (!isMediaReferenceValue(rawMedia)) {
      const mediaCell = vals.find(c => isMediaReferenceValue(String(c || '').trim()));
      rawMedia = mediaCell ? mediaCell.trim() : '';
    }

    if (isMediaReferenceValue(titleVal) && !rawMedia) {
      rawMedia = titleVal;
      titleVal = '';
    }

    if (
      rawMedia &&
      (extractYouTubeMeta(rawMedia) || extractVimeoMeta(rawMedia) || isDirectVideoFile(rawMedia))
    ) {
      if (!rawVid) rawVid = rawMedia;
      rawMedia = '';
    }

    const populatedCells = vals.filter(c => String(c || '').trim().length > 0).length;
    const hasDrillBodyData = Boolean(
      rawMedia || rawVid || rawCp || rawNotes || rawTags || explicitSubCat || rawCat
    );

    if (titleVal && !hasDrillBodyData && populatedCells <= 1 && !/^title$/i.test(titleVal)) {
      if (isBroadSubCategoryHeading(titleVal)) {
        currentSubCategory = titleVal;
        currentSectionTag = '';
      } else {
        currentSectionTag = titleVal;
        if (!currentSubCategory && /pass/i.test(titleVal)) currentSubCategory = 'Passing';
        else if (!currentSubCategory && /defen/i.test(titleVal)) currentSubCategory = 'Defending';
        else if (!currentSubCategory && /transition/i.test(titleVal)) currentSubCategory = 'Transition';
      }
      return;
    }

    if (!titleVal && (rawMedia || rawVid)) {
      const sourceRef = rawMedia || rawVid;
      const nonUrlText = vals.find(
        c => c && c.trim() !== sourceRef && !isMediaReferenceValue(c) && !/^\d+$/.test(c.trim())
      );
      if (nonUrlText) {
        titleVal = nonUrlText.trim();
      } else {
        const fileSeg = decodeURIComponent((sourceRef.split('/').pop() || '').split('?')[0] || '');
        titleVal =
          fileSeg
            .replace(/\.[^.]+$/, '')
            .replace(/[-_]+/g, ' ')
            .replace(/\b\w/g, ch => ch.toUpperCase()) || 'Drill #' + (sheetDrills.length + 1);
      }
    }

    if (!titleVal || /^(title|drill|name)$/i.test(titleVal)) return;
    if (!hasDrillBodyData && populatedCells <= 1) return;

    const bareFileName = rawMedia && isBareImageFilename(rawMedia) && !rawMedia.includes('/') ? rawMedia : '';
    const driveId = rawMedia ? extractGoogleDriveFileId(rawMedia) : '';
    const storedGifUrl = bareFileName ? '' : rawMedia;

    const finalCat = formatTabCategoryLabel(tabCategoryLabel, rawCat);
    const finalSubCat = explicitSubCat || currentSubCategory || '';
    const dedupeKey =
      finalCat.toLowerCase() +
      '|' +
      titleVal.toLowerCase() +
      '|' +
      (rawMedia || rawVid || '').toLowerCase();
    if (seenRecords.has(dedupeKey)) return;
    seenRecords.add(dedupeKey);

    const formattedCp = rawCp.replace(/\s*\|\s*/g, '\n');
    const tagsArr = rawTags ? rawTags.split(/[,#]+/).map(t => t.trim()).filter(Boolean) : [];
    if (currentSectionTag && !tagsArr.some(t => t.toLowerCase() === currentSectionTag.toLowerCase())) {
      tagsArr.unshift(currentSectionTag);
    }

    sheetDrills.push({
      id: 'gs_drill_' + rIdx + '_' + titleVal.toLowerCase().replace(/[^a-z0-9]/g, '_'),
      title: titleVal,
      category: finalCat,
      subCategory: finalSubCat,
      duration: parseInt(rawDur, 10) || 15,
      gifUrl: storedGifUrl,
      ...(driveId ? { driveFileId: driveId } : {}),
      ...(bareFileName ? { driveFileName: bareFileName } : {}),
      ...(rawVid ? { youtubeUrl: rawVid, videoUrl: rawVid } : {}),
      tags: tagsArr,
      coachingPoints: formattedCp,
      notes: rawNotes
    });
  });
}

export function parseHtmlTableIntoDrills(
  tbl: Element,
  tabLabel: string,
  sheetDrills: Array<Record<string, any>>,
  seenRecords: Set<string>
): void {
  if (!tbl) return;
  const trs = Array.from(tbl.querySelectorAll('tr'));
  const matrix = trs.map(tr => {
    const tds = Array.from(tr.querySelectorAll('td, th'));
    return tds.map(td => {
      const link = td.querySelector('a[href]');
      const href = link ? link.getAttribute('href') || '' : '';
      if (href.includes('google.com/url?')) {
        const qMatch = href.match(/[?&]q=([^&]+)/);
        if (qMatch) {
          try {
            return decodeURIComponent(qMatch[1]);
          } catch {
            // ignore decode errors
          }
        }
      }
      if (/^https?:\/\//i.test(href)) return href;
      return (td.textContent || '').trim();
    });
  });
  ingestDrillMatrix(matrix, tabLabel, sheetDrills, seenRecords);
}

export function mergeSyncedSheetDrills(
  drillLibrary: Array<Record<string, any>>,
  sheetDrills: Array<Record<string, any>>
): { changed: boolean; merged: Array<Record<string, any>> } {
  const fp = (arr: Array<Record<string, any>>) =>
    JSON.stringify(
      arr.map(d => [
        d.id,
        d.title,
        d.category,
        d.subCategory,
        d.tags,
        d.gifUrl,
        d.driveFileId,
        d.driveFolderId,
        d.driveFileName,
        d.youtubeUrl,
        d.videoUrl,
        d.defaultMuted,
        d.videoVariations,
        d.channelName,
        d.channelUrl,
        d.extraLinks,
        d.duration,
        d.coachingPoints,
        d.notes,
        d.customEdited,
        d.isCustomAdded,
        d.isMigratedTechnicalVideo,
        d.deleted,
        d.sortOrder
      ])
    );

  const prevFingerprint = fp(drillLibrary);
  const existingByKey = new Map<string, Record<string, any>>();
  drillLibrary.forEach(ex => {
    if (!ex) return;
    if (ex.id) existingByKey.set('id:' + String(ex.id).toLowerCase(), ex);
    if (ex.driveFileId) existingByKey.set('drive:' + String(ex.driveFileId).toLowerCase(), ex);
    if (ex.gifUrl) existingByKey.set('gif:' + String(ex.gifUrl).toLowerCase(), ex);
    if (ex.title) existingByKey.set('title:' + String(ex.title).toLowerCase(), ex);
  });

  const merged = sheetDrills.map(sd => {
    const match =
      (sd.id && existingByKey.get('id:' + String(sd.id).toLowerCase())) ||
      (sd.driveFileId && existingByKey.get('drive:' + String(sd.driveFileId).toLowerCase())) ||
      (sd.gifUrl && existingByKey.get('gif:' + String(sd.gifUrl).toLowerCase())) ||
      (sd.title && existingByKey.get('title:' + String(sd.title).toLowerCase())) ||
      null;

    if (match && match.customEdited) {
      const mergedDrill: Record<string, any> = Object.assign({}, sd, {
        id: match.id || sd.id,
        title: match.title || sd.title,
        category: match.category || sd.category,
        subCategory: match.subCategory !== undefined ? match.subCategory : sd.subCategory,
        duration: match.duration || sd.duration,
        tags: Array.isArray(match.tags) ? match.tags : sd.tags,
        gifUrl: match.gifUrl !== undefined ? match.gifUrl : sd.gifUrl,
        driveFileId: match.driveFileId !== undefined ? match.driveFileId : sd.driveFileId,
        driveFolderId: match.driveFolderId !== undefined ? match.driveFolderId : sd.driveFolderId,
        driveFileName: match.driveFileName !== undefined ? match.driveFileName : sd.driveFileName,
        youtubeUrl: match.youtubeUrl || '',
        videoUrl: match.videoUrl || match.youtubeUrl || '',
        videoVariations: Array.isArray(match.videoVariations) ? match.videoVariations : [],
        channelName: match.channelName || '',
        channelUrl: match.channelUrl || '',
        extraLinks: match.extraLinks || '',
        coachingPoints: match.coachingPoints !== undefined ? match.coachingPoints : sd.coachingPoints,
        notes: match.notes !== undefined ? match.notes : sd.notes,
        isMigratedTechnicalVideo: Boolean(match.isMigratedTechnicalVideo),
        customEdited: true,
        deleted: Boolean(match.deleted),
        updatedAt: match.updatedAt || Date.now()
      });
      if (typeof match.defaultMuted === 'boolean') mergedDrill.defaultMuted = match.defaultMuted;
      else delete mergedDrill.defaultMuted;
      if (Array.isArray(match.comments)) mergedDrill.comments = match.comments;
      else delete mergedDrill.comments;
      if (typeof match.sortOrder === 'number') mergedDrill.sortOrder = match.sortOrder;
      else delete mergedDrill.sortOrder;
      return mergedDrill;
    }

    if (match) {
      const next: Record<string, any> = Object.assign({}, sd, {
        id: match.id || sd.id
      });
      if (match.driveFileId && !next.driveFileId) next.driveFileId = match.driveFileId;
      if (match.driveFolderId && !next.driveFolderId) next.driveFolderId = match.driveFolderId;
      if (match.driveFileName && !next.driveFileName) next.driveFileName = match.driveFileName;
      if (match.gifUrl && (!next.gifUrl || Boolean(match.driveFileId))) {
        next.gifUrl = match.gifUrl;
      }
      if (!next.youtubeUrl && (match.youtubeUrl || match.videoUrl)) {
        next.youtubeUrl = match.youtubeUrl || match.videoUrl;
        next.videoUrl = match.videoUrl || match.youtubeUrl;
      }
      if (typeof match.defaultMuted === 'boolean') next.defaultMuted = match.defaultMuted;
      if (match.isMigratedTechnicalVideo) next.isMigratedTechnicalVideo = true;
      if (Array.isArray(match.comments)) next.comments = match.comments;
      if (match.deleted) next.deleted = true;
      if (typeof match.sortOrder === 'number') next.sortOrder = match.sortOrder;
      return next;
    }

    return sd;
  });

  const sheetTitles = new Set(sheetDrills.map(d => String(d.title || '').trim().toLowerCase()));
  const seenMergedCustomKeys = new Set<string>();
  merged.forEach(md => {
    if (!md) return;
    if (md.id) seenMergedCustomKeys.add('id:' + String(md.id).toLowerCase());
    if (md.driveFileId) seenMergedCustomKeys.add('drive:' + String(md.driveFileId).toLowerCase());
    if (md.gifUrl) seenMergedCustomKeys.add('gif:' + String(md.gifUrl).toLowerCase());
    if (md.youtubeUrl) seenMergedCustomKeys.add('yt:' + String(md.youtubeUrl).toLowerCase());
    if (md.title) seenMergedCustomKeys.add('title:' + String(md.title).toLowerCase());
  });
  drillLibrary.forEach(existing => {
    if (!existing) return;
    if (
      !existing.isCustomAdded &&
      !existing.customEdited &&
      !existing.deleted &&
      !existing.isMigratedTechnicalVideo &&
      !existing.gifUrl &&
      !existing.driveFileId &&
      !getDrillVideoUrl(existing) &&
      !hasVisibleDrillContent(existing)
    ) {
      return;
    }
    const tKey = String(existing.title || '').trim().toLowerCase();
    if (!existing.isCustomAdded && !existing.isMigratedTechnicalVideo && sheetTitles.has(tKey)) return;
    const kId = existing.id ? 'id:' + String(existing.id).toLowerCase() : '';
    const kDrive = existing.driveFileId ? 'drive:' + String(existing.driveFileId).toLowerCase() : '';
    const kGif = existing.gifUrl ? 'gif:' + String(existing.gifUrl).toLowerCase() : '';
    const exVid = getDrillVideoUrl(existing);
    const kYt = exVid ? 'yt:' + exVid.toLowerCase() : '';
    const kTitle = tKey ? 'title:' + tKey : '';
    if (
      (kId && seenMergedCustomKeys.has(kId)) ||
      (kDrive && seenMergedCustomKeys.has(kDrive)) ||
      (kGif && seenMergedCustomKeys.has(kGif)) ||
      (kYt && seenMergedCustomKeys.has(kYt)) ||
      (kTitle && seenMergedCustomKeys.has(kTitle))
    ) {
      return;
    }
    [kId, kDrive, kGif, kYt, kTitle].filter(Boolean).forEach(k => seenMergedCustomKeys.add(k));
    merged.push(existing);
  });

  const finalMerged = sortDrillsByOrder(merged);
  return { changed: prevFingerprint !== fp(finalMerged), merged: finalMerged };
}
