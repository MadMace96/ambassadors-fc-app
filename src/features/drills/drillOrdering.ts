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

  // Replace the occupied scope slots in `drillLibrary` with `reorderedScope` order
  // while leaving filtered-out items in place.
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
