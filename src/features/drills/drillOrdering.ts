import { canonicalDrillMediaId, getDrillVideoVariations } from '../../shared/utils/media.ts';

export function hasExplicitDrillOrdering(drills: Array<Record<string, any>>): boolean {
  return Array.isArray(drills) && drills.some(d => d && typeof d.sortOrder === 'number' && isFinite(d.sortOrder));
}

export function sortDrillsByOrder<T extends Record<string, any>>(drills: T[]): T[] {
  if (!Array.isArray(drills) || drills.length <= 1 || !hasExplicitDrillOrdering(drills)) {
    return Array.isArray(drills) ? drills.slice() : [];
  }
  return drills
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const aOrd = typeof a.item?.sortOrder === 'number' && isFinite(a.item.sortOrder) ? a.item.sortOrder : Number.MAX_SAFE_INTEGER;
      const bOrd = typeof b.item?.sortOrder === 'number' && isFinite(b.item.sortOrder) ? b.item.sortOrder : Number.MAX_SAFE_INTEGER;
      if (aOrd !== bOrd) return aOrd - bOrd;
      return a.idx - b.idx;
    })
    .map(entry => entry.item);
}

/**
 * Reorders `targetDrill` inside the underlying `drillLibrary` array so that within
 * `visibleScopedDrills` it lands at `requestedScopeRank` (1-based), then re-indexes
 * `sortOrder` (1..N) across the full library so surrounding drills shift cleanly.
 */
export function reorderDrillWithinScope(
  drillLibrary: Array<Record<string, any>>,
  visibleScopedDrills: Array<Record<string, any>>,
  targetDrill: Record<string, any>,
  requestedScopeRank: number
): { moved: boolean; newRank: number; totalInScope: number } {
  if (!Array.isArray(drillLibrary) || !Array.isArray(visibleScopedDrills) || !targetDrill || visibleScopedDrills.length < 2) {
    return { moved: false, newRank: 1, totalInScope: visibleScopedDrills?.length || 0 };
  }

  const normalized = sortDrillsByOrder(drillLibrary);
  drillLibrary.splice(0, drillLibrary.length, ...normalized);

  const curScopeIdx = visibleScopedDrills.indexOf(targetDrill);
  if (curScopeIdx < 0) {
    return { moved: false, newRank: 1, totalInScope: visibleScopedDrills.length };
  }

  const clampedRank = Math.max(1, Math.min(Math.round(requestedScopeRank), visibleScopedDrills.length));
  const targetScopeIdx = clampedRank - 1;
  if (targetScopeIdx === curScopeIdx) {
    return { moved: false, newRank: clampedRank, totalInScope: visibleScopedDrills.length };
  }

  const curLibIdx = drillLibrary.indexOf(targetDrill);
  if (curLibIdx < 0) {
    return { moved: false, newRank: clampedRank, totalInScope: visibleScopedDrills.length };
  }

  const reorderedScope = visibleScopedDrills.slice();
  const [removedFromScope] = reorderedScope.splice(curScopeIdx, 1);
  reorderedScope.splice(targetScopeIdx, 0, removedFromScope);

  const scopeSet = new Set(visibleScopedDrills);
  let scopeCursor = 0;
  for (let i = 0; i < drillLibrary.length; i++) {
    if (scopeSet.has(drillLibrary[i])) {
      drillLibrary[i] = reorderedScope[scopeCursor++];
    }
  }

  const nowTs = Date.now();
  drillLibrary.forEach((d, idx) => {
    if (!d) return;
    const prevOrd = d.sortOrder;
    d.sortOrder = idx + 1;
    if (prevOrd !== d.sortOrder || d === targetDrill) {
      d.updatedAt = Math.max(Number(d.updatedAt || 0), nowTs);
    }
  });

  return { moved: true, newRank: clampedRank, totalInScope: visibleScopedDrills.length };
}

export function combineDrillsAsVariation(
  sourceDrill: Record<string, any>,
  targetDrill: Record<string, any>
): { combined: boolean; addedClips: number } {
  if (!sourceDrill || !targetDrill || sourceDrill === targetDrill || sourceDrill.deleted || targetDrill.deleted) {
    return { combined: false, addedClips: 0 };
  }

  const nowTs = Date.now();
  const existingTargetVariations = getDrillVideoVariations(targetDrill);
  const seenMediaKeys = new Set<string>(existingTargetVariations.map(v => canonicalDrillMediaId(v.url)));

  const nextVariations: Array<Record<string, any>> = Array.isArray(targetDrill.videoVariations)
    ? targetDrill.videoVariations.map((v: any, idx: number) =>
        typeof v === 'string'
          ? { id: 'var_' + nowTs + '_' + idx, label: 'Variation ' + (idx + 2), url: v }
          : { ...v }
      )
    : [];

  let targetHasPrimary = Boolean(
    String(targetDrill.videoUrl || targetDrill.youtubeUrl || targetDrill.vimeoUrl || '').trim() ||
      existingTargetVariations.some(v => v.isPrimary)
  );

  const srcTitle = String(sourceDrill.title || '').trim();
  const sourceClips = getDrillVideoVariations(sourceDrill);
  let addedClips = 0;

  sourceClips.forEach((clip, idx) => {
    const canon = canonicalDrillMediaId(clip.url);
    if (!clip.url || seenMediaKeys.has(canon)) return;
    seenMediaKeys.add(canon);

    if (!targetHasPrimary) {
      targetDrill.videoUrl = clip.url;
      targetDrill.youtubeUrl = clip.url;
      if (!targetDrill.thumbUrl && clip.meta && clip.meta.thumbUrl) {
        targetDrill.thumbUrl = clip.meta.thumbUrl;
      }
      targetHasPrimary = true;
      addedClips++;
      return;
    }

    const baseLabel = clip.isPrimary
      ? srcTitle || 'Variation ' + (nextVariations.length + 2)
      : clip.label && srcTitle && !clip.label.toLowerCase().includes(srcTitle.toLowerCase())
        ? srcTitle + ' — ' + clip.label
        : clip.label || srcTitle || 'Variation ' + (nextVariations.length + 2);

    nextVariations.push({
      id: clip.id && clip.id !== 'primary' ? clip.id : 'var_' + nowTs + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
      label: baseLabel,
      url: clip.url,
      ...(clip.channelName ? { channelName: clip.channelName } : {}),
      ...(clip.channelUrl ? { channelUrl: clip.channelUrl } : {}),
      ...(typeof clip.defaultMuted === 'boolean' ? { defaultMuted: clip.defaultMuted } : {})
    });
    addedClips++;
  });

  if (nextVariations.length > 0) {
    targetDrill.videoVariations = nextVariations;
  }

  if (!targetDrill.channelName && sourceDrill.channelName) {
    targetDrill.channelName = sourceDrill.channelName;
  }
  if (!targetDrill.channelUrl && sourceDrill.channelUrl) {
    targetDrill.channelUrl = sourceDrill.channelUrl;
  }
  if (!targetDrill.thumbUrl && sourceDrill.thumbUrl) {
    targetDrill.thumbUrl = sourceDrill.thumbUrl;
  }

  if (!targetDrill.gifUrl && sourceDrill.gifUrl) {
    targetDrill.gifUrl = sourceDrill.gifUrl;
    if (!targetDrill.driveFileId && sourceDrill.driveFileId) targetDrill.driveFileId = sourceDrill.driveFileId;
    if (!targetDrill.driveFileName && sourceDrill.driveFileName) targetDrill.driveFileName = sourceDrill.driveFileName;
  }

  const dstExtra = String(targetDrill.extraLinks || '').trim();
  const srcExtra = String(sourceDrill.extraLinks || '').trim();
  if (srcExtra && !dstExtra.includes(srcExtra)) {
    targetDrill.extraLinks = dstExtra ? dstExtra + ', ' + srcExtra : srcExtra;
  }

  const mergedTags: string[] = Array.isArray(targetDrill.tags) ? targetDrill.tags.map(String) : [];
  const tagLowerSet = new Set(mergedTags.map(t => t.trim().toLowerCase()));
  (Array.isArray(sourceDrill.tags) ? sourceDrill.tags : []).forEach((t: any) => {
    const clean = String(t || '').trim();
    if (clean && !tagLowerSet.has(clean.toLowerCase())) {
      tagLowerSet.add(clean.toLowerCase());
      mergedTags.push(clean);
    }
  });
  if (mergedTags.length > 0) targetDrill.tags = mergedTags;

  const srcCp = String(sourceDrill.coachingPoints || '').trim();
  const dstCp = String(targetDrill.coachingPoints || '').trim();
  if (srcCp && !dstCp.includes(srcCp)) {
    targetDrill.coachingPoints = dstCp
      ? dstCp + '\n' + (srcTitle ? srcTitle + ': ' : '') + srcCp
      : srcCp;
  }

  const srcNotes = String(sourceDrill.notes || '').trim();
  const dstNotes = String(targetDrill.notes || '').trim();
  if (srcNotes && !dstNotes.includes(srcNotes)) {
    targetDrill.notes = dstNotes
      ? dstNotes + '\n' + (srcTitle ? srcTitle + ': ' : '') + srcNotes
      : srcNotes;
  }

  targetDrill.customEdited = true;
  targetDrill.updatedAt = nowTs;

  sourceDrill.deleted = true;
  sourceDrill.updatedAt = nowTs;

  return { combined: true, addedClips };
}
