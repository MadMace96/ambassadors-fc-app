import { getDrillVideoUrl } from '../../shared/utils/media.ts';
import { sortDrillsByOrder } from './drillOrdering.ts';
import { isBroadSubCategoryHeading } from './drillMediaHelpers.ts';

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
      lower.some(h => h === 'title' || h === 'drill' || h === 'name' || h === 'gif_url' || h === 'url' || h === 'link')
    ) {
      headerMap = {
        titleIdx: lower.findIndex(h => h.includes('title') || h === 'drill' || h === 'name'),
        catIdx: lower.findIndex(h => /^cat/.test(h)),
        subCatIdx: lower.findIndex(h => h.includes('sub')),
        durIdx: lower.findIndex(h => h.includes('dur') || h.includes('min') || h.includes('time')),
        gifIdx: lower.findIndex(
          h => h.includes('gif') || h.includes('url') || h.includes('diagram') || h.includes('image') || h.includes('link')
        ),
        tagsIdx: lower.findIndex(h => h.includes('tag')),
        cpIdx: lower.findIndex(h => h.includes('coach') || h.includes('point')),
        notesIdx: lower.findIndex(h => h.includes('note') || h.includes('setup') || h.includes('desc'))
      };
      return;
    }

    let titleVal = (headerMap && headerMap.titleIdx >= 0 ? vals[headerMap.titleIdx] : vals[0] || '').trim();
    const rawCat = (headerMap && headerMap.catIdx >= 0 ? vals[headerMap.catIdx] : '').trim();
    const explicitSubCat = (headerMap && headerMap.subCatIdx >= 0 ? vals[headerMap.subCatIdx] : '').trim();
    const rawDur = (headerMap && headerMap.durIdx >= 0 ? vals[headerMap.durIdx] : '15').trim();
    let rawGif = (headerMap && headerMap.gifIdx >= 0 ? vals[headerMap.gifIdx] : vals[1] || '').trim();
    const rawTags = (headerMap && headerMap.tagsIdx >= 0 ? vals[headerMap.tagsIdx] : '').trim();
    const rawCp = (headerMap && headerMap.cpIdx >= 0 ? vals[headerMap.cpIdx] : '').trim();
    const rawNotes = (headerMap && headerMap.notesIdx >= 0 ? vals[headerMap.notesIdx] : '').trim();

    if (!/^(https?:\/\/|drills\/)/i.test(rawGif)) {
      const urlInRow = vals.find(c => /^(https?:\/\/|drills\/)/i.test(String(c || '').trim()));
      rawGif = urlInRow ? urlInRow.trim() : '';
    }

    if (/^(https?:\/\/|drills\/)/i.test(titleVal) && !rawGif) {
      rawGif = titleVal;
      titleVal = '';
    }

    if (titleVal && !rawGif && !/^title$/i.test(titleVal)) {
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

    if (!titleVal && rawGif) {
      const nonUrlText = vals.find(c => c && c.trim() !== rawGif && !/^\d+$/.test(c.trim()));
      if (nonUrlText) {
        titleVal = nonUrlText.trim();
      } else {
        const fileSeg = decodeURIComponent((rawGif.split('/').pop() || '').split('?')[0] || '');
        titleVal =
          fileSeg
            .replace(/\.[^.]+$/, '')
            .replace(/[-_]+/g, ' ')
            .replace(/\b\w/g, ch => ch.toUpperCase()) || 'Drill #' + (sheetDrills.length + 1);
      }
    }

    if (!titleVal || /^title$/i.test(titleVal) || !rawGif) return;

    const finalCat = formatTabCategoryLabel(tabCategoryLabel, rawCat);
    const finalSubCat = explicitSubCat || currentSubCategory || '';
    const dedupeKey = finalCat.toLowerCase() + '|' + titleVal.toLowerCase() + '|' + rawGif.toLowerCase();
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
      gifUrl: rawGif,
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
        d.youtubeUrl,
        d.videoVariations,
        d.channelName,
        d.channelUrl,
        d.extraLinks,
        d.duration,
        d.coachingPoints,
        d.notes,
        d.customEdited,
        d.isCustomAdded,
        d.deleted,
        d.sortOrder
      ])
    );

  const prevFingerprint = fp(drillLibrary);
  const existingByGifOrTitle = new Map<string, Record<string, any>>();
  drillLibrary.forEach(ex => {
    if (!ex) return;
    if (ex.gifUrl) existingByGifOrTitle.set('gif:' + String(ex.gifUrl).toLowerCase(), ex);
    if (ex.title) existingByGifOrTitle.set('title:' + String(ex.title).toLowerCase(), ex);
  });

  const merged = sheetDrills.map(sd => {
    const match =
      existingByGifOrTitle.get('gif:' + String(sd.gifUrl).toLowerCase()) ||
      existingByGifOrTitle.get('title:' + String(sd.title).toLowerCase());
    if (!match) return sd;

    const preservedDriveMeta = {
      ...(match.driveFileId ? { driveFileId: match.driveFileId } : {}),
      ...(match.driveFolderId ? { driveFolderId: match.driveFolderId } : {}),
      ...(match.driveFileName ? { driveFileName: match.driveFileName } : {}),
      ...(Array.isArray(match.comments) && match.comments.length > 0 ? { comments: match.comments } : {})
    };

    if (match.customEdited) {
      return Object.assign({}, sd, preservedDriveMeta, {
        id: match.id || sd.id,
        title: match.title || sd.title,
        category: match.category || sd.category,
        subCategory: match.subCategory !== undefined ? match.subCategory : sd.subCategory,
        duration: match.duration || sd.duration,
        tags: Array.isArray(match.tags) ? match.tags : sd.tags,
        gifUrl: match.gifUrl !== undefined ? match.gifUrl : sd.gifUrl,
        youtubeUrl: match.youtubeUrl || '',
        videoUrl: match.videoUrl || match.youtubeUrl || '',
        videoVariations: Array.isArray(match.videoVariations) ? match.videoVariations : [],
        channelName: match.channelName || '',
        channelUrl: match.channelUrl || '',
        extraLinks: match.extraLinks || '',
        coachingPoints: match.coachingPoints !== undefined ? match.coachingPoints : sd.coachingPoints,
        notes: match.notes !== undefined ? match.notes : sd.notes,
        customEdited: true,
        deleted: Boolean(match.deleted),
        sortOrder: typeof match.sortOrder === 'number' ? match.sortOrder : undefined,
        updatedAt: match.updatedAt || Date.now()
      });
    }

    const matchGif = String(match.gifUrl || '').trim();
    const keepMatchGif = Boolean(matchGif && (/^\/?drills\//i.test(matchGif) || /\/api\/drive-media-proxy|drive\.google\.com|googleusercontent\.com/i.test(matchGif)));
    return Object.assign(
      {},
      sd,
      preservedDriveMeta,
      keepMatchGif ? { gifUrl: matchGif } : {},
      typeof match.sortOrder === 'number' ? { sortOrder: match.sortOrder } : {}
    );
  });

  const sheetTitles = new Set(sheetDrills.map(d => String(d.title || '').toLowerCase()));
  const seenMergedCustomKeys = new Set<string>();
  merged.forEach(md => {
    if (!md) return;
    if (md.id) seenMergedCustomKeys.add('id:' + String(md.id).toLowerCase());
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
      !getDrillVideoUrl(existing)
    ) {
      return;
    }
    const tKey = String(existing.title || '').trim().toLowerCase();
    if (!existing.isCustomAdded && !existing.isMigratedTechnicalVideo && sheetTitles.has(tKey)) return;
    const kId = existing.id ? 'id:' + String(existing.id).toLowerCase() : '';
    const kGif = existing.gifUrl ? 'gif:' + String(existing.gifUrl).toLowerCase() : '';
    const exVid = getDrillVideoUrl(existing);
    const kYt = exVid ? 'yt:' + exVid.toLowerCase() : '';
    const kTitle = tKey ? 'title:' + tKey : '';
    if (
      (kId && seenMergedCustomKeys.has(kId)) ||
      (kGif && seenMergedCustomKeys.has(kGif)) ||
      (kYt && seenMergedCustomKeys.has(kYt)) ||
      (kTitle && seenMergedCustomKeys.has(kTitle))
    ) {
      return;
    }
    [kId, kGif, kYt, kTitle].filter(Boolean).forEach(k => seenMergedCustomKeys.add(k));
    merged.push(existing);
  });

  const finalMerged = sortDrillsByOrder(merged);
  return { changed: prevFingerprint !== fp(finalMerged), merged: finalMerged };
}
