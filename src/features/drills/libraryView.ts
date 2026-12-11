import {
  getDrillMediaDriveConfig,
  getDrillMediaDriveIndex
} from '../../core/drillMediaResolver.ts';
import {
  getDriveConnectedEmail,
  hasDriveAccessToken,
  hydrateDriveImagesInContainer
} from '../../core/driveOAuthClient.ts';
import { notifyNavigationTabChanged } from '../../core/navigationHistory.ts';
import {
  deriveChannelLabelFromUrl,
  extractYouTubeMeta,
  getDrillVideoMeta,
  getDrillVideoVariations,
  resolveDrillMediaCandidates,
  sanitizeExternalHttpUrl
} from '../../shared/utils/media.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { renderBulletListHtml } from '../session-builder/bulletEditor.ts';
import {
  doesDrillMatchCreator,
  hasVisibleDrillContent,
  hydrateVimeoThumbCards,
  renderDrillCreatorTagHtml,
  renderDrillExtraLinksHtml,
  renderDrillVariationChipsHtml,
  renderDrillVideoThumbHtml
} from './curriculumAnalytics.ts';
import { doesDrillHaveGifMedia } from './drillMediaHelpers.ts';
import type { ClubEngagementStore } from '../../core/engagementTracking.ts';
import { combineDrillsAsVariation, sortDrillsByOrder } from './drillOrdering.ts';

let activeDraggedLibraryDrill: Record<string, any> | null = null;

export function openEnlargedDiagramModalView(
  titleOrDrillObj: string | Record<string, any>,
  imgUrl?: string,
  coachingPoints?: string,
  extraMeta?: Record<string, any>
): void {
  const modal = document.getElementById('enlargedDiagramModal');
  const titleEl = document.getElementById('enlargedDiagramTitle');
  const stageEl = document.getElementById('enlargedDiagramMediaStage');
  const ptsWrap = document.getElementById('enlargedDiagramPointsWrap');
  const ptsText = document.getElementById('enlargedDiagramPointsText');
  if (!modal || !stageEl) return;

  const isObjArg = Boolean(titleOrDrillObj && typeof titleOrDrillObj === 'object');
  const obj = isObjArg ? (titleOrDrillObj as Record<string, any>) : null;
  const title = obj ? obj.title || 'Drill' : (titleOrDrillObj as string);
  const rawGifUrl = obj ? obj.gifUrl || '' : imgUrl || '';
  const rawPoints = obj ? obj.coachingPoints || '' : coachingPoints || '';
  const meta = obj ? obj : extraMeta || {};
  const ytMeta = extractYouTubeMeta(meta.youtubeUrl || '');
  const variations = getDrillVideoVariations(meta);
  const creatorTagHtml = renderDrillCreatorTagHtml(meta);
  const extraLinksHtml = renderDrillExtraLinksHtml(meta.extraLinks || '');

  if (titleEl) titleEl.textContent = title || 'Drill';

  const mediaRes = resolveDrillMediaCandidates({
    gifUrl: rawGifUrl,
    driveFileId: meta.driveFileId,
    driveFileName: meta.driveFileName,
    title
  });
  const driveId = mediaRes.driveFileId;
  const resolvedSrc = mediaRes.candidates[0] || '';
  const mediaBlocks: string[] = [];

  if (ytMeta) {
    mediaBlocks.push(
      '<div class="drill-yt-embed-wrap" style="margin:0;">' +
        '<iframe src="' +
        escapeHtml(ytMeta.embedUrl) +
        '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen title="' +
        escapeHtml(title || 'Drill Video') +
        '"></iframe>' +
      '</div>'
    );
  }
  if (variations.length > 1) {
    mediaBlocks.push(
      '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
        '<span style="font-size:0.72rem;font-weight:900;color:#475569;text-transform:uppercase;">Attached Variations:</span>' +
        variations
          .map(
            v =>
              '<span class="badge badge-navy" style="font-weight:800;">' + escapeHtml(v.label) + '</span>'
          )
          .join('') +
      '</div>'
    );
  }
  if (resolvedSrc) {
    mediaBlocks.push(
      '<div class="gif-preview-wrap" style="width:100%;border:none;margin:0;cursor:default;">' +
        '<img id="enlargedDiagramImg" src="' +
        escapeHtml(resolvedSrc) +
        '" referrerpolicy="no-referrer" data-raw-path="' +
        escapeHtml(rawGifUrl || '') +
        '" data-drive-id="' +
        escapeHtml(driveId || '') +
        '" data-drive-name="' +
        escapeHtml(meta.driveFileName || '') +
        '" data-drill-title="' +
        escapeHtml(title || '') +
        '" data-fallback-step="0" onerror="handleDrillGifError(this, this.getAttribute(\'data-raw-path\'))" alt="Enlarged Drill GIF" style="max-width:100%;max-height:66vh;width:auto;height:auto;object-fit:contain;border-radius:8px;display:block;margin:0 auto;" />' +
      '</div>'
    );
  }
  if (creatorTagHtml || extraLinksHtml) {
    mediaBlocks.push('<div style="width:100%;display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' + creatorTagHtml + extraLinksHtml + '</div>');
  }

  stageEl.innerHTML =
    mediaBlocks.length > 0
      ? '<div style="width:100%;display:flex;flex-direction:column;gap:10px;">' + mediaBlocks.join('') + '</div>'
      : '<div style="padding:24px;color:#64748b;font-size:0.84rem;">No GIF or YouTube video attached for this drill.</div>';

  if (ptsWrap && ptsText) {
    if (rawPoints && rawPoints.trim()) {
      ptsText.innerHTML = renderBulletListHtml(rawPoints) || escapeHtml(rawPoints);
      ptsWrap.style.display = 'block';
    } else {
      ptsWrap.style.display = 'none';
    }
  }
  modal.classList.add('open');
  void hydrateDriveImagesInContainer(stageEl);
}

export function renderDrillLibraryView(ctx: {
  isClubAdmin: boolean;
  userLibraryAccess: { drills: boolean; videos: boolean };
  drillLibrary: Array<Record<string, any>>;
  activeDrillCreatorFilter: { name?: string; url?: string } | null;
  setActiveDrillCreatorFilter: (val: { name?: string; url?: string } | null) => void;
  drillVisibleLimit: number;
  setDrillVisibleLimit: (val: number) => void;
  openAdminDrillMetadataModal: (drillItem: Record<string, any> | null) => void;
  openDrillVideoInModal: (item: Record<string, any>, opts?: Record<string, any>) => void;
  appendDrillToCurrentSession: (d: Record<string, any>, opts?: Record<string, any>) => boolean;
  switchTab: (tabKey: string) => void;
  persistCurrentTeamState?: (opts?: { immediate?: boolean }) => Promise<void>;
  renderInBuilderDrillDrawerList?: () => void;
  getCurrentUser?: () => Record<string, any> | null;
  getCurrentUserRole?: () => string;
  getActiveTeamName?: () => string;
  getClubEngagement?: () => ClubEngagementStore;
  setClubEngagement?: (next: ClubEngagementStore) => void;
  publishActivityNotification?: (input: {
    kind: 'drill_comment_added';
    teamName: string;
    entityId: string;
    entityType: 'drill';
    title: string;
    eventDate: string;
    targetRoles?: string[];
  }) => void;
  updateWorkspaceBadges?: () => void;
  openCustomConfirmModal?: (opts: {
    title?: string;
    message?: string;
    detailsHtml?: string;
    confirmBtnClass?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    onConfirm?: () => void;
    onCancel?: () => void;
  }) => void;
  showToast: (msg: string) => void;
}): void {
  const grid = document.getElementById('drillLibraryGrid');
  const headingEl = document.getElementById('drillLibraryHeading');
  const creatorBannerEl = document.getElementById('drillCreatorPageBanner');
  const searchEl = document.getElementById('drillSearchInput') as HTMLInputElement | null;
  const catEl = document.getElementById('drillCategoryFilter') as HTMLSelectElement | null;
  const subCatEl = document.getElementById('drillSubCategoryFilter') as HTMLSelectElement | null;
  const tagEl = document.getElementById('drillTagFilter') as HTMLSelectElement | null;
  const mediaEl = document.getElementById('drillMediaFilter') as HTMLSelectElement | null;
  const mediaCoverageEl = document.getElementById('drillMediaCoverageSummary');
  const addNewBtn = document.getElementById('adminAddNewDrillBtn');
  if (addNewBtn) addNewBtn.style.display = ctx.isClubAdmin ? 'inline-flex' : 'none';
  const bulkImportBtn = document.getElementById('adminBulkImportDrillsBtn');
  if (bulkImportBtn) bulkImportBtn.style.display = ctx.isClubAdmin ? 'inline-flex' : 'none';
  const driveSyncBar = document.getElementById('adminDriveFolderSyncBar');
  const driveUrlInput = document.getElementById('driveFolderUrlInput') as HTMLInputElement | null;
  const driveBadge = document.getElementById('driveFolderSyncStatusBadge');
  const connectDriveAdminBtn = document.getElementById('connectGoogleDriveAdminBtn') as HTMLButtonElement | null;
  const driveAuthBanner = document.getElementById('drillDriveAuthBanner');
  const idxState = getDrillMediaDriveIndex();
  const driveConnected = hasDriveAccessToken();
  const driveEmail = getDriveConnectedEmail();

  if (driveSyncBar) {
    driveSyncBar.style.display = ctx.isClubAdmin ? 'block' : 'none';
    if (ctx.isClubAdmin) {
      const cfg = getDrillMediaDriveConfig();
      if (driveUrlInput && document.activeElement !== driveUrlInput) {
        driveUrlInput.value = cfg.folderUrl;
      }
      if (connectDriveAdminBtn) {
        const labelSpan = connectDriveAdminBtn.querySelector('span');
        if (labelSpan) {
          labelSpan.textContent = driveConnected
            ? 'Drive Connected' + (driveEmail ? ' (' + driveEmail.split('@')[0] + ')' : '')
            : 'Connect Google Drive';
        }
      }
      if (driveBadge) {
        if (idxState.accessState === 'ok') {
          driveBadge.className = 'badge badge-emerald';
          driveBadge.textContent = idxState.files.length + ' Drive GIFs Cached';
        } else if (idxState.accessState === 'private') {
          driveBadge.className = 'badge badge-red';
          driveBadge.textContent = driveConnected
            ? 'Signed-in account lacks folder access'
            : 'Folder Private — Connect Drive or Share Link';
        } else if (idxState.files.length > 0) {
          driveBadge.className = 'badge badge-navy';
          driveBadge.textContent = idxState.files.length + ' Cached (Offline Ready)';
        } else {
          driveBadge.className = 'badge badge-amber';
          driveBadge.textContent = idxState.accessState === 'unreachable' ? 'Drive Unreachable' : 'Drive Ready to Sync';
        }
      }
    }
  }
  if (driveAuthBanner) {
    const showCoachDriveBanner =
      ctx.userLibraryAccess.drills &&
      idxState.accessState === 'private' &&
      !driveConnected;
    driveAuthBanner.style.display = showCoachDriveBanner ? 'block' : 'none';
  }
  if (!grid) return;

  if (!ctx.userLibraryAccess.drills) {
    grid.innerHTML = '';
    if (creatorBannerEl) creatorBannerEl.style.display = 'none';
    return;
  }

  const validDrills = sortDrillsByOrder(ctx.drillLibrary.filter(hasVisibleDrillContent));
  const creatorFilter = ctx.activeDrillCreatorFilter;
  const isCreatorView = Boolean(creatorFilter && (creatorFilter.name || creatorFilter.url));
  const creatorScopedDrills = isCreatorView && creatorFilter ? validDrills.filter(d => doesDrillMatchCreator(d, creatorFilter)) : validDrills;

  if (headingEl) {
    headingEl.textContent = isCreatorView && creatorFilter ? (creatorFilter.name || 'Creator') + ' — Drills' : 'Drill Library';
  }

  if (creatorBannerEl) {
    if (isCreatorView && creatorFilter) {
      const creatorLabel = creatorFilter.name || deriveChannelLabelFromUrl(creatorFilter.url) || 'Creator';
      const matchedUrl =
        creatorFilter.url || (creatorScopedDrills.find(d => sanitizeExternalHttpUrl(d.channelUrl || ''))?.channelUrl || '');
      const safeChannelUrl = sanitizeExternalHttpUrl(matchedUrl);
      creatorBannerEl.style.display = 'block';
      creatorBannerEl.innerHTML =
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">' +
            '<button type="button" id="clearDrillCreatorPageBtn" class="btn btn-outline btn-sm">&larr; All Drills</button>' +
            '<div>' +
              '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">' +
                '<h3 style="margin:0;font-size:1.05rem;font-weight:900;color:#0A2647;">' + escapeHtml(creatorLabel) + '</h3>' +
                '<span class="badge badge-navy">' + creatorScopedDrills.length + ' ' + (creatorScopedDrills.length === 1 ? 'Drill' : 'Drills') + '</span>' +
              '</div>' +
              '<div style="font-size:0.74rem;color:#475569;margin-top:2px;">Showing all drills in your library from this creator.</div>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">' +
            (safeChannelUrl
              ? '<a href="' + escapeHtml(safeChannelUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm" style="text-decoration:none;">Visit Channel &rarr;</a>'
              : '') +
            (ctx.isClubAdmin
              ? '<button type="button" id="creatorPageAddDrillBtn" class="btn btn-emerald btn-sm">+ Add Drill for ' + escapeHtml(creatorLabel) + '</button>'
              : '') +
          '</div>' +
        '</div>';

      const backBtn = document.getElementById('clearDrillCreatorPageBtn');
      if (backBtn) {
        backBtn.onclick = () => {
          ctx.setActiveDrillCreatorFilter(null);
          ctx.setDrillVisibleLimit(24);
          notifyNavigationTabChanged('drills');
          renderDrillLibraryView({ ...ctx, activeDrillCreatorFilter: null, drillVisibleLimit: 24 });
        };
      }
      const addForCreatorBtn = document.getElementById('creatorPageAddDrillBtn');
      if (addForCreatorBtn) {
        addForCreatorBtn.onclick = () => {
          ctx.openAdminDrillMetadataModal(null);
          const chNameInput = document.getElementById('modalDrillChannelNameInput') as HTMLInputElement | null;
          const chUrlInput = document.getElementById('modalDrillChannelUrlInput') as HTMLInputElement | null;
          if (chNameInput) chNameInput.value = creatorLabel;
          if (chUrlInput && safeChannelUrl) chUrlInput.value = safeChannelUrl;
        };
      }
    } else {
      creatorBannerEl.style.display = 'none';
      creatorBannerEl.innerHTML = '';
    }
  }

  const selectedCat = catEl ? catEl.value : 'ALL';
  const selectedSubCat = subCatEl ? subCatEl.value : 'ALL';
  const selectedTag = tagEl ? tagEl.value : 'ALL';
  const selectedMedia = mediaEl ? mediaEl.value : 'ALL';

  const totalScopedCount = creatorScopedDrills.length;
  const animatedCount = creatorScopedDrills.filter(d => doesDrillHaveGifMedia(d)).length;
  const missingGifCount = Math.max(0, totalScopedCount - animatedCount);
  const videoCount = creatorScopedDrills.filter(d => Boolean(getDrillVideoMeta(d))).length;

  if (mediaEl) {
    mediaEl.innerHTML =
      '<option value="ALL">All Media (' + totalScopedCount + ')</option>' +
      '<option value="HAS_GIF">Has GIF (' + animatedCount + ')</option>' +
      '<option value="MISSING_GIF">Missing GIF (' + missingGifCount + ')</option>' +
      '<option value="HAS_VIDEO">Has Video (' + videoCount + ')</option>';
    mediaEl.value = ['ALL', 'HAS_GIF', 'MISSING_GIF', 'HAS_VIDEO'].includes(selectedMedia) ? selectedMedia : 'ALL';
  }

  if (mediaCoverageEl) {
    if (totalScopedCount === 0) {
      mediaCoverageEl.style.display = 'none';
      mediaCoverageEl.innerHTML = '';
    } else {
      const showingMissing = (mediaEl ? mediaEl.value : selectedMedia) === 'MISSING_GIF';
      mediaCoverageEl.style.display = 'flex';
      mediaCoverageEl.innerHTML =
        '<span class="badge badge-emerald">' + animatedCount + ' animated GIF' + (animatedCount === 1 ? '' : 's') + '</span>' +
        '<span class="badge badge-navy">' + videoCount + ' with video</span>' +
        (missingGifCount > 0
          ? '<span class="badge badge-amber">' + missingGifCount + ' missing GIF</span>' +
            '<button type="button" id="drillShowMissingGifQuickBtn" class="btn btn-outline btn-sm" style="font-size:0.71rem;padding:2px 9px;">' +
              (showingMissing ? 'Show All Media' : 'Review Missing GIFs (' + missingGifCount + ')') +
            '</button>'
          : '<span class="badge badge-emerald">&#10003; 100% GIF Coverage</span>');
      const quickMissingBtn = document.getElementById('drillShowMissingGifQuickBtn');
      if (quickMissingBtn && mediaEl) {
        quickMissingBtn.onclick = () => {
          mediaEl.value = showingMissing ? 'ALL' : 'MISSING_GIF';
          ctx.setDrillVisibleLimit(24);
          renderDrillLibraryView({ ...ctx, drillVisibleLimit: 24 });
        };
      }
    }
  }

  if (catEl) {
    const categories = Array.from(new Set(creatorScopedDrills.map(d => d.category).filter(Boolean))).sort();
    catEl.innerHTML =
      '<option value="ALL">All Categories (' +
      creatorScopedDrills.length +
      ')</option>' +
      categories
        .map(c => {
          const count = creatorScopedDrills.filter(d => (d.category || '').toLowerCase() === String(c).toLowerCase()).length;
          return '<option value="' + escapeHtml(c) + '"' + (c === selectedCat ? ' selected' : '') + '>' + escapeHtml(c) + ' (' + count + ')</option>';
        })
        .join('');
  }

  const scopedByCat =
    selectedCat === 'ALL'
      ? creatorScopedDrills
      : creatorScopedDrills.filter(d => (d.category || '').toLowerCase() === selectedCat.toLowerCase());

  if (subCatEl) {
    const subCategories = Array.from(new Set(scopedByCat.map(d => d.subCategory).filter(Boolean))).sort();
    subCatEl.innerHTML =
      '<option value="ALL">All Sub-Categories</option>' +
      subCategories
        .map(sc => '<option value="' + escapeHtml(sc) + '"' + (sc === selectedSubCat ? ' selected' : '') + '>' + escapeHtml(sc) + '</option>')
        .join('');
  }

  const scopedBySub =
    selectedSubCat === 'ALL'
      ? scopedByCat
      : scopedByCat.filter(d => (d.subCategory || '').toLowerCase() === selectedSubCat.toLowerCase());

  if (tagEl) {
    const allTags = Array.from(new Set(scopedBySub.flatMap(d => (Array.isArray(d.tags) ? d.tags : [])).filter(Boolean))).sort();
    tagEl.innerHTML =
      '<option value="ALL">All Tags</option>' +
      allTags.map(t => '<option value="' + escapeHtml(t) + '"' + (t === selectedTag ? ' selected' : '') + '>#' + escapeHtml(t) + '</option>').join('');
  }

  const query = (searchEl ? searchEl.value : '').trim().toLowerCase();
  const cat = catEl ? catEl.value : 'ALL';
  const subCat = subCatEl ? subCatEl.value : 'ALL';
  const tagVal = tagEl ? tagEl.value : 'ALL';
  const mediaVal = mediaEl ? mediaEl.value : 'ALL';

  const filtered = creatorScopedDrills.filter(d => {
    if (cat !== 'ALL' && (d.category || '').toLowerCase() !== cat.toLowerCase()) return false;
    if (subCat !== 'ALL' && (d.subCategory || '').toLowerCase() !== subCat.toLowerCase()) return false;
    if (tagVal !== 'ALL') {
      const dTags = Array.isArray(d.tags) ? d.tags.map((t: string) => t.toLowerCase()) : [];
      if (!dTags.includes(tagVal.toLowerCase())) return false;
    }
    if (mediaVal === 'HAS_GIF' && !doesDrillHaveGifMedia(d)) return false;
    if (mediaVal === 'MISSING_GIF' && doesDrillHaveGifMedia(d)) return false;
    if (mediaVal === 'HAS_VIDEO' && !getDrillVideoMeta(d)) return false;
    if (!query) return true;
    const varLabels = Array.isArray(d.videoVariations)
      ? d.videoVariations.map((v: any) => String((v && v.label) || '')).filter(Boolean)
      : [];
    return [d.title, d.category, d.subCategory, d.coachingPoints, d.notes, d.channelName, d.channelUrl, d.extraLinks, ...varLabels, ...(Array.isArray(d.tags) ? d.tags : [])]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });

  const displayedDrills = filtered.slice(0, ctx.drillVisibleLimit);

  grid.innerHTML =
    filtered.length === 0
      ? '<div style="grid-column:1/-1;text-align:center;padding:28px;color:#64748b;font-size:0.86rem;">No drills match your filter.</div>'
      : displayedDrills
          .map((d, idx) => {
            const gifRes = resolveDrillMediaCandidates({
              gifUrl: d.gifUrl,
              driveFileId: d.driveFileId,
              driveFileName: d.driveFileName,
              title: d.title
            });
            const resolvedGif = gifRes.candidates[0] || '';
            const vMeta = getDrillVideoMeta(d);
            const variations = getDrillVideoVariations(d);
            const creatorTagHtml = renderDrillCreatorTagHtml(d);
            const extraLinksHtml = renderDrillExtraLinksHtml(d.extraLinks);
            const varChipsHtml = renderDrillVariationChipsHtml(d, 'drill-var-chip-btn', 'data-drill-vid-idx', idx);
            const tagsHtml = (Array.isArray(d.tags) ? d.tags : []).map((t: string) => '<span class="tag-chip">#' + escapeHtml(t) + '</span>').join('');
            const canDragCombine = Boolean(ctx.isClubAdmin && filtered.length > 1);
            const metaParts: string[] = [];
            if (d.subCategory) metaParts.push('<span>' + escapeHtml(d.subCategory) + '</span>');
            if (creatorTagHtml) metaParts.push(creatorTagHtml);
            return (
              '<div class="lib-card' +
              (canDragCombine ? ' is-combinable-drill' : '') +
              '" data-drill-idx="' +
              idx +
              '"' +
              (canDragCombine ? ' draggable="true"' : '') +
              '>' +
                '<div class="lib-card-body">' +
                  '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">' +
                    '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">' +
                      (canDragCombine
                        ? '<span class="drill-combine-drag-handle" title="Drag onto another drill to combine as a variation" aria-label="Drag to combine">&#8942;&#8942;</span>'
                        : '') +
                      '<span class="badge badge-navy">' + escapeHtml(d.category || 'Technical') + '</span>' +
                      (vMeta ? '<span class="badge badge-red">' + vMeta.badgeText + (variations.length > 1 ? ' (' + variations.length + ')' : '') + '</span>' : '') +
                    '</div>' +
                    '<span style="font-size:0.74rem;font-weight:700;color:#64748b;margin-left:auto;font-variant-numeric:tabular-nums;">' + (d.duration || 15) + ' min</span>' +
                  '</div>' +
                  '<h3 style="margin:0 0 ' + (metaParts.length > 0 ? '4px' : '8px') + ';font-size:0.96rem;font-weight:800;color:#0A2647;line-height:1.3;">' + escapeHtml(d.title) + '</h3>' +
                  (metaParts.length > 0
                    ? '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:8px;font-size:0.73rem;font-weight:600;color:#475569;">' +
                        metaParts.join('<span style="color:#cbd5e1;">&middot;</span>') +
                      '</div>'
                    : '') +
                  (vMeta ? renderDrillVideoThumbHtml(d, 'data-drill-vid-idx="' + idx + '"') : '') +
                  varChipsHtml +
                  (resolvedGif
                    ? '<div class="gif-preview-wrap enlarge-drill-gif-btn" data-drill-idx="' + idx + '" title="Click to enlarge GIF">' +
                        '<img src="' + escapeHtml(resolvedGif) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-raw-path="' + escapeHtml(d.gifUrl || '') + '" data-drive-id="' + escapeHtml(gifRes.driveFileId || d.driveFileId || '') + '" data-drive-name="' + escapeHtml(d.driveFileName || '') + '" data-drill-title="' + escapeHtml(d.title || '') + '" data-fallback-step="0" onerror="handleDrillGifError(this, this.getAttribute(\'data-raw-path\'))" alt="' + escapeHtml(d.title) + '" class="gif-preview-img">' +
                        '<span class="gif-enlarge-hint">&#128269; Click to Enlarge</span>' +
                      '</div>'
                    : (!vMeta
                        ? '<div style="margin-bottom:8px;padding:10px 12px;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:8px;font-size:0.73rem;color:#64748b;display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
                            '<span>No animation attached.</span>' +
                            (ctx.isClubAdmin
                              ? '<button type="button" class="btn btn-outline btn-sm edit-lib-drill-tags-btn" data-drill-idx="' + idx + '" style="font-size:0.7rem;padding:2px 8px;">+ Attach GIF</button>'
                              : '') +
                          '</div>'
                        : '')) +
                  extraLinksHtml +
                  (d.coachingPoints
                    ? '<div style="margin-bottom:8px;">' + renderBulletListHtml(d.coachingPoints, { boxClass: 'readonly-bullet-box cp-accent' }) + '</div>'
                    : '') +
                  (tagsHtml ? '<div>' + tagsHtml + '</div>' : '') +
                '</div>' +
                '<div class="lib-card-footer">' +
                  '<button type="button" class="btn btn-primary btn-sm add-drill-to-session-btn" data-drill-idx="' + idx + '">+ Add to Session</button>' +
                  '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
                    (ctx.isClubAdmin
                      ? '<button type="button" class="btn btn-outline btn-sm edit-lib-drill-tags-btn" data-drill-idx="' + idx + '">Edit Drill</button>'
                      : '') +
                    (vMeta
                      ? '<button type="button" class="btn btn-emerald btn-sm watch-drill-video-btn" data-drill-vid-idx="' + idx + '">&#9654; ' + (variations.length > 1 ? 'Watch Videos (' + variations.length + ')' : 'Watch Video') + '</button>'
                      : '') +
                  '</div>' +
                '</div>' +
              '</div>'
            );
          })
          .join('') +
        (filtered.length > displayedDrills.length
          ? '<div style="grid-column:1/-1;display:flex;align-items:center;justify-content:center;gap:12px;padding:12px 8px;">' +
              '<span style="font-size:0.78rem;font-weight:700;color:#64748b;">Showing ' + displayedDrills.length + ' of ' + filtered.length + ' drills</span>' +
              '<button type="button" id="showMoreDrillsBtn" class="btn btn-outline btn-sm">Show 24 More</button>' +
            '</div>'
          : '');

  const showMoreDrillsBtn = document.getElementById('showMoreDrillsBtn');
  if (showMoreDrillsBtn) {
    showMoreDrillsBtn.onclick = () => {
      const nextLimit = ctx.drillVisibleLimit + 24;
      ctx.setDrillVisibleLimit(nextLimit);
      renderDrillLibraryView({ ...ctx, drillVisibleLimit: nextLimit });
    };
  }

  hydrateVimeoThumbCards(grid);
  void hydrateDriveImagesInContainer(grid);

  const hoverPopover = document.getElementById('drillHoverZoomPopover');
  const hoverTitleEl = document.getElementById('drillHoverZoomTitle');
  const hoverImgEl = document.getElementById('drillHoverZoomImg') as HTMLImageElement | null;
  const hideHoverZoom = () => {
    if (hoverPopover) hoverPopover.classList.remove('visible');
  };
  if (typeof window !== 'undefined' && !(window as unknown as Record<string, unknown>).__afcHoverZoomScrollHookBound) {
    (window as unknown as Record<string, unknown>).__afcHoverZoomScrollHookBound = true;
    window.addEventListener('scroll', hideHoverZoom, { passive: true, capture: true });
  }
  const positionHoverZoom = (evt: MouseEvent) => {
    if (!hoverPopover || !hoverPopover.classList.contains('visible')) return;
    const pad = 16;
    const rect = hoverPopover.getBoundingClientRect();
    const popW = rect.width || 460;
    const popH = rect.height || 360;
    let left = evt.clientX + 20;
    if (left + popW > window.innerWidth - pad) {
      left = evt.clientX - popW - 20;
    }
    left = Math.max(pad, Math.min(left, window.innerWidth - popW - pad));
    let top = evt.clientY - Math.round(popH / 2);
    top = Math.max(pad, Math.min(top, window.innerHeight - popH - pad));
    hoverPopover.style.left = left + 'px';
    hoverPopover.style.top = top + 'px';
  };

  grid.querySelectorAll('.gif-preview-wrap.enlarge-drill-gif-btn').forEach(node => {
    const el = node as HTMLElement;
    el.addEventListener('mouseenter', evt => {
      if (window.matchMedia && window.matchMedia('(hover: none)').matches) return;
      const img = el.querySelector('img');
      const d = filtered[parseInt(el.getAttribute('data-drill-idx') || '0', 10)];
      if (!hoverPopover || !hoverImgEl || !img || !img.src) return;
      if (hoverTitleEl) hoverTitleEl.textContent = (d && d.title) || 'Drill Diagram';
      hoverImgEl.src = img.currentSrc || img.src;
      hoverPopover.classList.add('visible');
      positionHoverZoom(evt as MouseEvent);
    });
    el.addEventListener('mousemove', evt => positionHoverZoom(evt as MouseEvent));
    el.addEventListener('mouseleave', hideHoverZoom);
  });

  grid.querySelectorAll('.drill-video-thumb-card[data-drill-vid-idx], .watch-drill-video-btn[data-drill-vid-idx], .drill-var-chip-btn[data-drill-vid-idx]').forEach(node => {
    const el = node as HTMLElement;
    el.onclick = () => {
      hideHoverZoom();
      const d = filtered[parseInt(el.getAttribute('data-drill-vid-idx') || '0', 10)];
      const varIdxRaw = el.getAttribute('data-var-idx');
      const variationIndex = varIdxRaw !== null ? parseInt(varIdxRaw, 10) : 0;
      if (d) ctx.openDrillVideoInModal(d, { previewOnly: true, variationIndex });
    };
  });

  grid.querySelectorAll('.enlarge-drill-gif-btn').forEach(node => {
    const el = node as HTMLElement;
    el.onclick = () => {
      hideHoverZoom();
      const d = filtered[parseInt(el.getAttribute('data-drill-idx') || '0', 10)];
      if (d) openEnlargedDiagramModalView(d);
    };
  });
  grid.querySelectorAll('.edit-lib-drill-tags-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      if (!ctx.isClubAdmin) return;
      const d = filtered[parseInt(btn.getAttribute('data-drill-idx') || '0', 10)];
      if (d) ctx.openAdminDrillMetadataModal(d);
    };
  });
  grid.querySelectorAll('.add-drill-to-session-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const d = filtered[parseInt(btn.getAttribute('data-drill-idx') || '0', 10)];
      if (d && ctx.appendDrillToCurrentSession(d)) {
        ctx.switchTab('builder');
        ctx.showToast('Added "' + d.title + '" to Session Builder!');
      }
    };
  });

  if (ctx.isClubAdmin) {
    const clearCombineDragState = () => {
      activeDraggedLibraryDrill = null;
      grid.querySelectorAll('.lib-card').forEach(c => {
        c.classList.remove('is-dragging-drill', 'is-combine-drop-target');
      });
    };

    const executeDrillCombine = (srcDrill: Record<string, any>, dstDrill: Record<string, any>) => {
      const res = combineDrillsAsVariation(srcDrill, dstDrill);
      if (!res.combined) return;
      if (typeof ctx.persistCurrentTeamState === 'function') {
        void ctx.persistCurrentTeamState({ immediate: true });
      }
      renderDrillLibraryView(ctx);
      if (typeof ctx.renderInBuilderDrillDrawerList === 'function') {
        ctx.renderInBuilderDrillDrawerList();
      }
      if (typeof ctx.updateWorkspaceBadges === 'function') {
        ctx.updateWorkspaceBadges();
      }
      ctx.showToast(
        'Combined "' +
          (srcDrill.title || 'Drill') +
          '" into "' +
          (dstDrill.title || 'Drill') +
          '" as a variation.'
      );
    };

    grid.querySelectorAll('.lib-card[data-drill-idx]').forEach(node => {
      const card = node as HTMLElement;
      const cardIdx = parseInt(card.getAttribute('data-drill-idx') || '-1', 10);
      const cardDrill = displayedDrills[cardIdx];
      if (!cardDrill) return;

      card.addEventListener('dragstart', evt => {
        const targetEl = evt.target as HTMLElement | null;
        if (targetEl && targetEl.closest('input, textarea, select')) {
          evt.preventDefault();
          return;
        }
        hideHoverZoom();
        activeDraggedLibraryDrill = cardDrill;
        card.classList.add('is-dragging-drill');
        if (evt.dataTransfer) {
          evt.dataTransfer.effectAllowed = 'move';
          evt.dataTransfer.setData('text/plain', String(cardIdx));
        }
      });

      card.addEventListener('dragend', () => {
        clearCombineDragState();
      });

      card.addEventListener('dragover', evt => {
        if (!activeDraggedLibraryDrill || activeDraggedLibraryDrill === cardDrill) return;
        evt.preventDefault();
        if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'move';
        card.classList.add('is-combine-drop-target');
      });

      card.addEventListener('dragenter', evt => {
        if (!activeDraggedLibraryDrill || activeDraggedLibraryDrill === cardDrill) return;
        evt.preventDefault();
        card.classList.add('is-combine-drop-target');
      });

      card.addEventListener('dragleave', evt => {
        const related = evt.relatedTarget as Node | null;
        if (!related || !card.contains(related)) {
          card.classList.remove('is-combine-drop-target');
        }
      });

      card.addEventListener('drop', evt => {
        evt.preventDefault();
        const srcDrill = activeDraggedLibraryDrill;
        clearCombineDragState();
        if (!srcDrill || srcDrill === cardDrill) return;

        const srcTitle = String(srcDrill.title || 'Source Drill').trim();
        const dstTitle = String(cardDrill.title || 'Target Drill').trim();
        if (typeof ctx.openCustomConfirmModal === 'function') {
          ctx.openCustomConfirmModal({
            title: 'Combine Drills as Variation',
            message: 'Combine "' + srcTitle + '" into "' + dstTitle + '" as a variation?',
            detailsHtml:
              '<div style="font-size:0.78rem;line-height:1.45;">' +
                '<strong>' + escapeHtml(dstTitle) + '</strong> keeps its primary clip and gains <strong>' + escapeHtml(srcTitle) + '</strong> as an attached variation (plus unique tags and notes). ' +
                '<span style="color:#b45309;">' + escapeHtml(srcTitle) + '</span> will be removed as a standalone card.' +
              '</div>',
            confirmBtnClass: 'btn btn-emerald btn-sm',
            confirmLabel: 'Combine as Variation',
            cancelLabel: 'Cancel',
            onConfirm: () => executeDrillCombine(srcDrill, cardDrill)
          });
        } else {
          executeDrillCombine(srcDrill, cardDrill);
        }
      });
    });
  }
}
