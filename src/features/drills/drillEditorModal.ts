import {
  getDrillMediaDriveConfig,
  getDrillMediaDriveIndex,
  getLocalDrillMediaFiles,
  getPrimaryDriveGifUrl
} from '../../core/drillMediaResolver.ts';
import { hydrateDriveImagesInContainer } from '../../core/driveOAuthClient.ts';
import { DRILL_QUICK_TAG_GROUPS } from '../../shared/constants.ts';
import { getSortedQuickTagGroups } from '../../shared/technicalTaxonomy.ts';
import {
  canonicalDrillMediaId,
  deriveChannelLabelFromUrl,
  escapeHtml,
  extractFacebookMeta,
  extractGoogleDriveFileId,
  extractInstagramMeta,
  extractVimeoMeta,
  extractYouTubeMeta,
  getDrillVideoMeta,
  getDrillVideoUrl,
  getDrillVideoVariations,
  isDirectVideoFile,
  resolveDrillMediaCandidates,
  sanitizeExternalHttpUrl
} from '../../shared/utils/index.ts';
import type { PublishNotificationInput } from '../../shared/contracts.ts';
import { fetchDrillMediaMeta } from './curriculumAnalytics.ts';
import { mountBulletEditor } from '../session-builder/bulletEditor.ts';

export interface DrillEditorModalContext {
  getIsClubAdmin: () => boolean;
  getCurrentUserRole?: () => string;
  getCurrentUserEmail?: () => string;
  getActiveTeamName?: () => string;
  getDrillLibrary: () => any[];
  rememberRecentDrillTags: (tagsList: string[]) => void;
  getRecentDrillTags: () => string[];
  appendDrillToCurrentSession?: (d: Record<string, any>, opts?: Record<string, any>) => boolean;
  switchTab?: (tabKey: string) => void;
  markHeadCoachDrillWritePending?: () => void;
  persistCurrentTeamState: (opts?: any) => void;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
  renderDrillLibrary: () => void;
  renderInBuilderDrillDrawerList: () => void;
  updateWorkspaceBadges: () => void;
  showToast: (msg: string) => void;
}

export function loadRecentDrillTagsMemory(): string[] {
  try {
    const storedRecentTags = JSON.parse(localStorage.getItem('afc_recent_drill_tags') || '[]');
    if (Array.isArray(storedRecentTags)) return storedRecentTags;
  } catch { /* fall back to empty recent tag memory */ }
  return [];
}

export function appendRecentDrillTagsMemory(current: string[], tagsList: string[]): string[] {
  if (!Array.isArray(tagsList) || tagsList.length === 0) return current;
  const merged = [...current];
  tagsList.forEach(tag => {
    const clean = String(tag || '').trim().replace(/^#/, '');
    if (!clean) return;
    const existingIdx = merged.findIndex(t => t.toLowerCase() === clean.toLowerCase());
    if (existingIdx >= 0) merged.splice(existingIdx, 1);
    merged.unshift(clean);
  });
  const next = merged.slice(0, 10);
  try {
    localStorage.setItem('afc_recent_drill_tags', JSON.stringify(next));
  } catch { /* ignore storage quota errors */ }
  return next;
}

export function openDrillVideoInModalController(
  item: any,
  options: any,
  openVideoItemInModal: (vidItem: any, opts?: any) => void
): void {
  if (!item) return;
  const variations = getDrillVideoVariations(item);
  const vUrl = getDrillVideoUrl(item);
  if (variations.length === 0 && !vUrl) return;
  const reqIdx = typeof options?.variationIndex === 'number' ? options.variationIndex : 0;
  const safeIdx = variations.length > 0 ? Math.max(0, Math.min(reqIdx, variations.length - 1)) : 0;
  const chosen = variations[safeIdx];
  openVideoItemInModal({
    title: item.title || 'Drill Video',
    category: item.category || 'Technical',
    subCategory: item.subCategory || '',
    tags: Array.isArray(item.tags) ? item.tags : [],
    url: chosen ? chosen.url : vUrl,
    channelName: (chosen && chosen.channelName) || item.channelName || '',
    channelUrl: (chosen && chosen.channelUrl) || item.channelUrl || '',
    defaultMuted: chosen && typeof chosen.defaultMuted === 'boolean' ? chosen.defaultMuted : item.defaultMuted,
    videoVariations: variations
  }, { ...(options || {}), variationIndex: safeIdx });
}

export interface CreatorDrillsPageContext {
  setCreatorFilter: (filter: { name: string; url: string }) => void;
  setDrillVisibleLimit: (limit: number) => void;
  teardownActiveVimeoPlayer: () => void;
  closeInBuilderDrillDrawer: () => void;
  switchTab: (tabKey: string) => void;
}

export function openCreatorDrillsPageController(
  creatorName: string,
  creatorUrl: string,
  ctx: CreatorDrillsPageContext
): void {
  const cleanName = String(creatorName || '').trim();
  const safeUrl = sanitizeExternalHttpUrl(creatorUrl || '');
  const displayLabel = cleanName || deriveChannelLabelFromUrl(safeUrl) || 'Creator';
  ctx.setCreatorFilter({ name: displayLabel, url: safeUrl });

  ctx.teardownActiveVimeoPlayer();
  const vidModal = document.getElementById('embeddedVideoModal');
  const vidStage = document.getElementById('embeddedVideoStage');
  if (vidStage) vidStage.innerHTML = '';
  if (vidModal) vidModal.classList.remove('open');
  const diagModal = document.getElementById('enlargedDiagramModal');
  if (diagModal) diagModal.classList.remove('open');
  ctx.closeInBuilderDrillDrawer();

  const searchEl = document.getElementById('drillSearchInput') as HTMLInputElement | null;
  const catEl = document.getElementById('drillCategoryFilter') as HTMLSelectElement | null;
  const subCatEl = document.getElementById('drillSubCategoryFilter') as HTMLSelectElement | null;
  const tagEl = document.getElementById('drillTagFilter') as HTMLSelectElement | null;
  ctx.setDrillVisibleLimit(24);
  if (searchEl) searchEl.value = '';
  if (catEl) catEl.value = 'ALL';
  if (subCatEl) subCatEl.value = 'ALL';
  if (tagEl) tagEl.value = 'ALL';

  ctx.switchTab('drills');
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

export interface DrillVariationDraftRow {
  label: string;
  url: string;
}

export interface DrillEditorState {
  activeEditingDrillItem: any | null;
  activeDrillModalMode: 'edit' | 'create';
  pendingDeleteDrillConfirm: boolean;
  variationRows: DrillVariationDraftRow[];
}

export function createDrillEditorController(ctx: DrillEditorModalContext) {
  const state: DrillEditorState = {
    activeEditingDrillItem: null,
    activeDrillModalMode: 'edit',
    pendingDeleteDrillConfirm: false,
    variationRows: []
  };

  function renderVariationRows(): void {
    const listEl = document.getElementById('modalDrillVideoVariationsList');
    if (!listEl) return;
    if (state.variationRows.length === 0) {
      listEl.innerHTML =
        '<div style="font-size:0.71rem;color:#64748b;padding:4px 2px;">No extra variations attached yet. Click <strong>+ Add Video Variation</strong> above to add more angles or progressions.</div>';
      return;
    }
    listEl.innerHTML = state.variationRows
      .map((row, rIdx) => {
        const cleanUrl = (row.url || '').trim();
        const isValid =
          !cleanUrl ||
          Boolean(
            extractYouTubeMeta(cleanUrl) ||
              extractVimeoMeta(cleanUrl) ||
              extractInstagramMeta(cleanUrl) ||
              extractFacebookMeta(cleanUrl) ||
              isDirectVideoFile(cleanUrl)
          );
        return (
          '<div class="drill-variation-editor-row" data-var-row-idx="' + rIdx + '" style="background:#ffffff;border:1px solid ' + (isValid ? '#cbd5e1' : '#f59e0b') + ';border-radius:8px;padding:7px 8px;display:grid;grid-template-columns:155px 1fr auto;gap:6px;align-items:center;">' +
            '<input type="text" class="input drill-var-label-input" data-var-row-idx="' + rIdx + '" value="' + escapeHtml(row.label) + '" placeholder="Variation ' + (rIdx + 2) + ' label" style="font-size:0.78rem;padding:6px 8px;">' +
            '<input type="url" class="input drill-var-url-input" data-var-row-idx="' + rIdx + '" value="' + escapeHtml(row.url) + '" placeholder="YouTube, Vimeo, Instagram, or Facebook link..." style="font-size:0.78rem;padding:6px 8px;">' +
            '<button type="button" class="btn btn-outline btn-sm remove-drill-var-btn" data-var-row-idx="' + rIdx + '" title="Remove variation" style="color:#dc2626;border-color:#fecaca;padding:5px 8px;font-weight:900;">&times;</button>' +
          '</div>'
        );
      })
      .join('');

    listEl.querySelectorAll('.drill-var-label-input').forEach(node => {
      const inp = node as HTMLInputElement;
      const idx = parseInt(inp.getAttribute('data-var-row-idx') || '-1', 10);
      inp.oninput = () => {
        if (state.variationRows[idx]) state.variationRows[idx].label = inp.value;
      };
    });
    listEl.querySelectorAll('.drill-var-url-input').forEach(node => {
      const inp = node as HTMLInputElement;
      const idx = parseInt(inp.getAttribute('data-var-row-idx') || '-1', 10);
      inp.oninput = () => {
        if (state.variationRows[idx]) state.variationRows[idx].url = inp.value;
        const rowWrap = inp.closest('.drill-variation-editor-row') as HTMLElement | null;
        if (rowWrap) {
          const val = inp.value.trim();
          const ok =
            !val ||
            Boolean(
              extractYouTubeMeta(val) ||
                extractVimeoMeta(val) ||
                extractInstagramMeta(val) ||
                extractFacebookMeta(val) ||
                isDirectVideoFile(val)
            );
          rowWrap.style.borderColor = ok ? '#cbd5e1' : '#f59e0b';
        }
      };
    });
    listEl.querySelectorAll('.remove-drill-var-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute('data-var-row-idx') || '-1', 10);
        if (idx >= 0) {
          state.variationRows.splice(idx, 1);
          renderVariationRows();
        }
      };
    });
  }

  function closeDrillEditor(): void {
    state.activeEditingDrillItem = null;
    state.activeDrillModalMode = 'edit';
    state.pendingDeleteDrillConfirm = false;
    const drillEditModal = document.getElementById('drillEditModal');
    if (drillEditModal) drillEditModal.classList.remove('open');
  }

  function canModifyDrillItem(_drillItem: any): boolean {
    if (ctx.getIsClubAdmin()) return true;
    const role = typeof ctx.getCurrentUserRole === 'function' ? ctx.getCurrentUserRole() : '';
    return role === 'Head Coach';
  }

  function openAdminDrillMetadataModal(drillItem: any = null): void {
    if (!canModifyDrillItem(drillItem)) return;
    const modal = document.getElementById('drillEditModal');
    const modalBadgeEl = document.getElementById('drillEditModalBadge');
    const modalTitleEl = document.getElementById('drillEditModalTitle');
    const modalSubEl = document.getElementById('drillEditModalSubtitle');
    const titleInput = document.getElementById('modalDrillTitleInput') as HTMLInputElement | null;
    const catInput = document.getElementById('modalDrillCategoryInput') as HTMLSelectElement | null;
    const subCatInput = document.getElementById('modalDrillSubCategoryInput') as HTMLInputElement | null;
    const durInput = document.getElementById('modalDrillDurationInput') as HTMLInputElement | null;
    const ytInput = document.getElementById('modalDrillYoutubeUrlInput') as HTMLInputElement | null;
    const ytHint = document.getElementById('modalDrillYoutubePreviewHint');
    const chNameInput = document.getElementById('modalDrillChannelNameInput') as HTMLInputElement | null;
    const chUrlInput = document.getElementById('modalDrillChannelUrlInput') as HTMLInputElement | null;
    const audioSelect = document.getElementById('modalDrillDefaultAudioSelect') as HTMLSelectElement | null;
    const tagsInput = document.getElementById('modalDrillTagsInput') as HTMLInputElement | null;
    const driveFileSel = document.getElementById('modalDrillDriveFileSelect') as HTMLSelectElement | null;
    const gifUrlInput = document.getElementById('modalDrillGifUrlInput') as HTMLInputElement | null;
    const clearGifBtn = document.getElementById('modalDrillClearGifBtn') as HTMLButtonElement | null;
    const gifHintEl = document.getElementById('modalDrillGifHint');
    const gifPreviewWrap = document.getElementById('modalDrillGifPreviewWrap');
    const pointsInput = document.getElementById('modalDrillPointsInput') as HTMLTextAreaElement | null;
    const pointsMount = document.getElementById('modalDrillPointsBulletMount');
    const notesInput = document.getElementById('modalDrillNotesInput') as HTMLTextAreaElement | null;
    const notesMount = document.getElementById('modalDrillNotesBulletMount');
    const recentSection = document.getElementById('modalDrillRecentTagsSection');
    const recentWrap = document.getElementById('modalDrillRecentTagsWrap');
    const quickWrap = document.getElementById('modalDrillQuickTagsWrap');
    const saveBtn = document.getElementById('saveDrillEditModalBtn');
    const saveAndAddSessionBtn = document.getElementById('saveDrillAndAddToSessionBtn');
    const deleteBtn = document.getElementById('deleteDrillModalBtn');
    if (!modal || !titleInput || !tagsInput) return;

    const isCreateMode = !drillItem;
    const isAdmin = ctx.getIsClubAdmin();
    state.activeDrillModalMode = isCreateMode ? 'create' : 'edit';
    state.activeEditingDrillItem = drillItem || null;
    state.pendingDeleteDrillConfirm = false;

    if (modalBadgeEl) {
      modalBadgeEl.textContent = isAdmin ? 'Admin Drill Editor' : 'Head Coach Drill Builder';
    }
    if (modalTitleEl) modalTitleEl.textContent = isCreateMode ? 'Add New Drill / Video' : 'Edit Drill, Tags & Links';
    if (modalSubEl) {
      modalSubEl.textContent = isCreateMode
        ? 'Create a new drill with a GIF animation, #tags, YouTube/Vimeo/Instagram/Facebook link, and coaching bullets — save to the library or add straight to your session plan.'
        : 'Update GIF animation, #tags, video link, creator tag, and coaching points. Syncs across all coaches\' devices.';
    }
    if (saveBtn) saveBtn.textContent = isCreateMode ? 'Add Drill to Library' : 'Save Drill Changes';
    if (saveAndAddSessionBtn) {
      saveAndAddSessionBtn.style.display =
        isCreateMode && typeof ctx.appendDrillToCurrentSession === 'function' ? 'inline-flex' : 'none';
    }
    if (deleteBtn) {
      const drillIdStr = String((drillItem && drillItem.id) || '');
      const isDeletable = Boolean(
        !isCreateMode &&
        drillItem &&
        (drillItem.isCustomAdded ||
          drillItem.isMigratedTechnicalVideo ||
          drillIdStr.startsWith('local_drill_') ||
          drillIdStr.startsWith('gd_drill_'))
      );
      deleteBtn.style.display = isDeletable ? 'inline-flex' : 'none';
      deleteBtn.textContent = 'Delete Drill';
    }

    const d = drillItem || {};
    titleInput.value = d.title || '';
    if (catInput) catInput.value = d.category || 'Technical';
    if (subCatInput) subCatInput.value = d.subCategory || '';
    if (durInput) durInput.value = String(d.duration || 15);
    const primaryUrl = String(d.videoUrl || d.youtubeUrl || d.vimeoUrl || '').trim() || getDrillVideoUrl(d) || '';
    if (ytInput) ytInput.value = primaryUrl;
    if (chNameInput) chNameInput.value = d.channelName || '';
    if (chUrlInput) chUrlInput.value = d.channelUrl || '';
    if (audioSelect) audioSelect.value = d.defaultMuted === false ? 'audio' : 'muted';
    tagsInput.value = Array.isArray(d.tags) ? d.tags.join(', ') : '';
    if (pointsInput) pointsInput.value = d.coachingPoints || '';
    if (notesInput) notesInput.value = d.notes || '';

    const driveIndex = getDrillMediaDriveIndex();
    const driveFiles = Array.isArray(driveIndex.files) ? driveIndex.files : [];
    const localFiles = getLocalDrillMediaFiles();
    const currentDriveId = extractGoogleDriveFileId(d.driveFileId || d.gifUrl || '');
    const sortedLocalFiles = [...localFiles].sort((a, b) =>
      String((a.subFolder ? a.subFolder + '/' : '') + a.name).localeCompare(
        String((b.subFolder ? b.subFolder + '/' : '') + b.name)
      )
    );
    const sortedDriveFiles = [...driveFiles].sort((a, b) =>
      String((a.subFolder ? a.subFolder + '/' : '') + a.name).localeCompare(
        String((b.subFolder ? b.subFolder + '/' : '') + b.name)
      )
    );

    const rawGifStr = String(d.gifUrl || '').trim();
    const isCurrentLocalUrl = /^\/drills\//i.test(rawGifStr);

    if (driveFileSel) {
      const totalAvailable = sortedLocalFiles.length + sortedDriveFiles.length;
      const hasCurrentDriveInList = Boolean(currentDriveId && sortedDriveFiles.some(f => f.id === currentDriveId));
      const baseLabel =
        totalAvailable > 0
          ? '-- Choose Local or Google Drive GIF (' + totalAvailable + ' available) --'
          : '-- No Local/Drive GIFs Cached Yet (Paste URL Below) --';

      const localOptsHtml = sortedLocalFiles
        .map(f => {
          const val = 'local:' + f.relativeUrl;
          return (
            '<option value="' +
            escapeHtml(val) +
            '">' +
            escapeHtml('[Local] ' + (f.subFolder ? f.subFolder + ' / ' : '') + f.name) +
            '</option>'
          );
        })
        .join('');

      const driveOptsHtml = sortedDriveFiles
        .map(f =>
          '<option value="' +
          escapeHtml(f.id) +
          '">' +
          escapeHtml('[Drive] ' + (f.subFolder ? f.subFolder + ' / ' : '') + f.name) +
          '</option>'
        )
        .join('');

      driveFileSel.innerHTML =
        '<option value="">' +
        escapeHtml(baseLabel) +
        '</option>' +
        (currentDriveId && !hasCurrentDriveInList
          ? '<option value="' +
            escapeHtml(currentDriveId) +
            '">' +
            escapeHtml('Current Linked Drive File: ' + (d.driveFileName || currentDriveId)) +
            '</option>'
          : '') +
        localOptsHtml +
        driveOptsHtml;

      if (isCurrentLocalUrl && sortedLocalFiles.some(f => f.relativeUrl === rawGifStr)) {
        driveFileSel.value = 'local:' + rawGifStr;
      } else {
        driveFileSel.value = currentDriveId || '';
      }
    }

    const initialGifInputVal =
      rawGifStr &&
      !extractYouTubeMeta(rawGifStr) &&
      !extractVimeoMeta(rawGifStr) &&
      !extractInstagramMeta(rawGifStr) &&
      !extractFacebookMeta(rawGifStr) &&
      !isDirectVideoFile(rawGifStr)
        ? rawGifStr
        : currentDriveId
          ? getPrimaryDriveGifUrl(currentDriveId)
          : '';
    if (gifUrlInput) gifUrlInput.value = initialGifInputVal;

    const refreshModalGifPreview = () => {
      const selVal = (driveFileSel?.value || '').trim();
      const selLocalUrl = selVal.startsWith('local:') ? selVal.slice(6) : '';
      const selDriveId = selVal && !selVal.startsWith('local:') ? selVal : '';
      const rawVal = (gifUrlInput?.value || '').trim();
      const effDriveId = selDriveId || extractGoogleDriveFileId(rawVal) || '';
      const hasAnyGif = Boolean(selVal || rawVal);
      if (clearGifBtn) clearGifBtn.style.display = hasAnyGif ? 'inline-flex' : 'none';
      if (
        rawVal &&
        (extractYouTubeMeta(rawVal) ||
          extractVimeoMeta(rawVal) ||
          extractInstagramMeta(rawVal) ||
          extractFacebookMeta(rawVal) ||
          isDirectVideoFile(rawVal))
      ) {
        if (gifHintEl) {
          gifHintEl.style.color = '#b45309';
          gifHintEl.textContent = 'Use the Video / Social Link section below for video URLs.';
        }
        if (gifPreviewWrap) {
          gifPreviewWrap.style.display = 'none';
          gifPreviewWrap.innerHTML = '';
        }
        return;
      }
      if (!hasAnyGif) {
        if (gifHintEl) {
          gifHintEl.style.color = '#64748b';
          gifHintEl.textContent = 'Select a Local/Drive GIF above or paste a Google Drive link or image URL.';
        }
        if (gifPreviewWrap) {
          gifPreviewWrap.style.display = 'none';
          gifPreviewWrap.innerHTML = '';
        }
        return;
      }
      const matchedEntry = effDriveId ? driveFiles.find(f => f.id === effDriveId) : null;
      const matchedLocalEntry = selLocalUrl
        ? localFiles.find(f => f.relativeUrl === selLocalUrl)
        : localFiles.find(f => f.relativeUrl === rawVal);
      const previewFileName = (matchedLocalEntry && matchedLocalEntry.name) || (matchedEntry && matchedEntry.name) || d.driveFileName || '';
      const resolved = resolveDrillMediaCandidates({
        gifUrl: selLocalUrl || rawVal,
        driveFileId: effDriveId,
        driveFileName: previewFileName,
        title: titleInput.value.trim() || d.title || ''
      });
      const previewSrc = resolved.candidates[0] || selLocalUrl || '';
      if (gifHintEl) {
        gifHintEl.style.color = '#047857';
        gifHintEl.textContent = matchedLocalEntry
          ? '✓ Linked to Local GIF: ' + (matchedLocalEntry.subFolder ? matchedLocalEntry.subFolder + ' / ' : '') + matchedLocalEntry.name
          : matchedEntry
            ? '✓ Linked to Drive GIF: ' + (matchedEntry.subFolder ? matchedEntry.subFolder + ' / ' : '') + matchedEntry.name
            : effDriveId
              ? '✓ Linked to Google Drive file (' + effDriveId + ')'
              : '✓ Custom GIF / diagram source ready';
      }
      if (gifPreviewWrap) {
        if (previewSrc) {
          gifPreviewWrap.style.display = 'flex';
          gifPreviewWrap.innerHTML =
            '<img src="' +
            escapeHtml(previewSrc) +
            '" referrerpolicy="no-referrer" data-raw-path="' +
            escapeHtml(rawVal) +
            '" data-drive-id="' +
            escapeHtml(resolved.driveFileId || effDriveId) +
            '" data-drive-name="' +
            escapeHtml(previewFileName) +
            '" data-drill-title="' +
            escapeHtml(titleInput.value.trim() || d.title || 'Drill GIF') +
            '" data-fallback-step="0" onerror="handleDrillGifError(this, this.getAttribute(\'data-raw-path\'))" alt="Drill Animation Preview" class="gif-preview-img" style="max-height:175px;">';
          void hydrateDriveImagesInContainer(gifPreviewWrap);
        } else {
          gifPreviewWrap.style.display = 'none';
          gifPreviewWrap.innerHTML = '';
        }
      }
    };

    if (driveFileSel) {
      driveFileSel.onchange = () => {
        const pickedVal = driveFileSel.value.trim();
        if (gifUrlInput) {
          if (pickedVal.startsWith('local:')) {
            gifUrlInput.value = pickedVal.slice(6);
          } else {
            gifUrlInput.value = pickedVal ? getPrimaryDriveGifUrl(pickedVal) : '';
          }
        }
        refreshModalGifPreview();
      };
    }
    if (gifUrlInput) {
      gifUrlInput.oninput = () => {
        const rawTyped = gifUrlInput.value.trim();
        const typedId = extractGoogleDriveFileId(rawTyped);
        if (driveFileSel) {
          if (localFiles.some(f => f.relativeUrl === rawTyped)) {
            driveFileSel.value = 'local:' + rawTyped;
          } else {
            const matchingOpt = typedId ? Array.from(driveFileSel.options).find(o => o.value === typedId) : null;
            driveFileSel.value = matchingOpt ? matchingOpt.value : '';
          }
        }
        refreshModalGifPreview();
      };
    }
    if (clearGifBtn) {
      clearGifBtn.onclick = () => {
        if (driveFileSel) driveFileSel.value = '';
        if (gifUrlInput) gifUrlInput.value = '';
        refreshModalGifPreview();
      };
    }
    refreshModalGifPreview();

    const primaryCanon = primaryUrl ? canonicalDrillMediaId(primaryUrl) : '';
    const existingVariations = Array.isArray(d.videoVariations) ? d.videoVariations : [];
    state.variationRows = existingVariations
      .map((v: any, vIdx: number) => ({
        label: String((v && (v.label || v.title)) || ('Variation ' + (vIdx + 2))).trim(),
        url: String((v && (typeof v === 'string' ? v : v.url || v.videoUrl || v.youtubeUrl)) || '').trim()
      }))
      .filter((v: DrillVariationDraftRow) => v.url && canonicalDrillMediaId(v.url) !== primaryCanon);
    renderVariationRows();

    const addVarBtn = document.getElementById('addDrillVideoVariationBtn');
    if (addVarBtn) {
      addVarBtn.onclick = () => {
        state.variationRows.push({
          label: 'Variation ' + (state.variationRows.length + 2),
          url: ''
        });
        renderVariationRows();
        const listEl = document.getElementById('modalDrillVideoVariationsList');
        const inputs = listEl ? listEl.querySelectorAll('.drill-var-url-input') : null;
        const lastInp = inputs && inputs.length > 0 ? (inputs[inputs.length - 1] as HTMLInputElement) : null;
        if (lastInp) lastInp.focus();
      };
    }

    if (pointsMount && pointsInput) {
      mountBulletEditor(pointsMount, pointsInput.value, {
        placeholderMain: 'Main coaching point (e.g. Check shoulder before receiving)...',
        placeholderSub: 'Subpoint detail...',
        onChange: (val: string) => { pointsInput.value = val; }
      });
    }
    if (notesMount && notesInput) {
      mountBulletEditor(notesMount, notesInput.value, {
        placeholderMain: 'Grid size, cones/poles, rotation, or setup rule...',
        placeholderSub: 'Progression or constraint detail...',
        onChange: (val: string) => { notesInput.value = val; }
      });
    }

    let lastLookedUpVidKey = '';
    const initialVidMeta = getDrillVideoMeta(d);
    if (initialVidMeta) lastLookedUpVidKey = canonicalDrillMediaId(initialVidMeta.url || primaryUrl);
    let ytLookupTimer: ReturnType<typeof setTimeout> | null = null;
    let lastAutoFilledTitle = '';
    const lastFetchedThumbUrl = String(d.thumbUrl || '').trim();
    if (modal) modal.dataset.pendingThumbUrl = lastFetchedThumbUrl;

    const inspectSupportedMediaUrl = (rawVal: string) => {
      const ytMeta = extractYouTubeMeta(rawVal);
      const vimeoMeta = !ytMeta ? extractVimeoMeta(rawVal) : null;
      const igMeta = !ytMeta && !vimeoMeta ? extractInstagramMeta(rawVal) : null;
      const fbMeta = !ytMeta && !vimeoMeta && !igMeta ? extractFacebookMeta(rawVal) : null;
      const directFile = !ytMeta && !vimeoMeta && !igMeta && !fbMeta && isDirectVideoFile(rawVal);
      return { ytMeta, vimeoMeta, igMeta, fbMeta, directFile };
    };

    const getUrlMediaKey = (rawVal: string) => {
      const { ytMeta, vimeoMeta, igMeta, fbMeta, directFile } = inspectSupportedMediaUrl(rawVal);
      if (ytMeta) return 'yt:' + ytMeta.id;
      if (vimeoMeta) return 'vimeo:' + vimeoMeta.id;
      if (igMeta) return 'ig:' + igMeta.id;
      if (fbMeta) return 'fb:' + fbMeta.id;
      if (directFile) return 'file:' + rawVal.trim().toLowerCase();
      return '';
    };

    const getPlatformLabel = (rawVal: string) => {
      const { ytMeta, vimeoMeta, igMeta, fbMeta } = inspectSupportedMediaUrl(rawVal);
      if (ytMeta) return 'YouTube';
      if (vimeoMeta) return 'Vimeo';
      if (igMeta) return 'Instagram';
      if (fbMeta) return 'Facebook';
      return 'Video';
    };

    const renderHintWithOptionalTitleBtn = (baseText: string, fetchedTitle: string, isWarning = false) => {
      if (!ytHint) return;
      ytHint.style.color = isWarning ? '#b45309' : '#047857';
      const curTitle = titleInput.value.trim();
      if (fetchedTitle && curTitle && curTitle !== fetchedTitle) {
        ytHint.innerHTML =
          escapeHtml(baseText) +
          ' <button type="button" id="applyFetchedDrillTitleBtn" class="btn btn-outline btn-sm" style="padding:1px 7px;font-size:0.68rem;margin-left:6px;">Use Suggested Title</button>';
        const applyBtn = document.getElementById('applyFetchedDrillTitleBtn');
        if (applyBtn) {
          applyBtn.onclick = () => {
            titleInput.value = fetchedTitle;
            lastAutoFilledTitle = fetchedTitle;
            ytHint.style.color = '#047857';
            ytHint.textContent = '✓ Applied title "' + fetchedTitle + '".';
          };
        }
      } else {
        ytHint.textContent = baseText;
      }
    };

    const lookupAndFillVideoChannel = async (rawVal: string, forceLookup = false, fromInitialOpen = false) => {
      const info = inspectSupportedMediaUrl(rawVal);
      const vidKey = getUrlMediaKey(rawVal);
      if (!vidKey || info.directFile) return;
      if (!forceLookup && vidKey === lastLookedUpVidKey && chNameInput?.value.trim() && chUrlInput?.value.trim() && titleInput.value.trim()) {
        return;
      }
      const prevKey = lastLookedUpVidKey;
      const changedVideo = !fromInitialOpen && prevKey !== vidKey;
      lastLookedUpVidKey = vidKey;
      const platformLabel = getPlatformLabel(rawVal);

      if (info.igMeta && !fromInitialOpen) {
        if (info.igMeta.creatorHandle && chNameInput && (changedVideo || !chNameInput.value.trim())) {
          chNameInput.value = info.igMeta.creatorHandle;
        }
        if (info.igMeta.creatorUrl && chUrlInput && (changedVideo || !chUrlInput.value.trim())) {
          chUrlInput.value = info.igMeta.creatorUrl;
        }
      } else if (info.fbMeta && !fromInitialOpen) {
        if (info.fbMeta.creatorSlug && chNameInput && (changedVideo || !chNameInput.value.trim())) {
          chNameInput.value = info.fbMeta.creatorSlug;
        }
        if (info.fbMeta.creatorUrl && chUrlInput && (changedVideo || !chUrlInput.value.trim())) {
          chUrlInput.value = info.fbMeta.creatorUrl;
        }
      }

      if (ytHint) {
        ytHint.style.color = '#1e4e8c';
        ytHint.textContent = '✓ Valid ' + platformLabel + ' link — looking up title and creator...';
      }

      const targetLookupUrl = info.ytMeta
        ? info.ytMeta.watchUrl
        : info.igMeta
          ? rawVal
          : info.fbMeta
            ? info.fbMeta.watchUrl
            : rawVal;
      const fetched = await fetchDrillMediaMeta(targetLookupUrl);
      if (!ytInput || getUrlMediaKey(ytInput.value.trim()) !== vidKey) return;

      if (fetched) {
        const fetchedTitle = String(fetched.title || '').trim();
        const fetchedAuthor = String(fetched.authorName || '').trim();
        const fetchedAuthorUrl = sanitizeExternalHttpUrl(fetched.authorUrl || '');
        const fetchedThumb = sanitizeExternalHttpUrl(fetched.thumbnailUrl || '');
        if (fetchedThumb && modal) {
          modal.dataset.pendingThumbUrl = fetchedThumb;
        }
        const curTitle = titleInput.value.trim();
        const isGenericPlaceholder = /^(youtube clip|vimeo clip|instagram|facebook|imported drill|training drill)/i.test(curTitle);
        const shouldFillTitle = Boolean(
          fetchedTitle &&
            (!curTitle ||
              (!fromInitialOpen && (curTitle === lastAutoFilledTitle || isGenericPlaceholder)))
        );
        if (shouldFillTitle && fetchedTitle) {
          titleInput.value = fetchedTitle;
          lastAutoFilledTitle = fetchedTitle;
        }
        if (fetchedAuthor && chNameInput && ((changedVideo && !fromInitialOpen) || !chNameInput.value.trim())) {
          chNameInput.value = fetchedAuthor;
        }
        if (fetchedAuthorUrl && chUrlInput && ((changedVideo && !fromInitialOpen) || !chUrlInput.value.trim())) {
          chUrlInput.value = fetchedAuthorUrl;
        }
        const filledParts: string[] = [];
        if (shouldFillTitle && fetchedTitle) filledParts.push('title');
        if (fetchedAuthor) filledParts.push('creator "' + fetchedAuthor + '"');
        if (fetchedAuthorUrl) filledParts.push('channel URL');
        if (filledParts.length > 0) {
          renderHintWithOptionalTitleBtn(
            '✓ ' + platformLabel + ' detected — auto-filled ' + filledParts.join(', ') + '.',
            shouldFillTitle ? '' : fetchedTitle
          );
        } else {
          renderHintWithOptionalTitleBtn(
            '✓ Valid ' + platformLabel + ' link attached — opens in the player modal.',
            fetchedTitle
          );
        }
      } else if (ytHint) {
        ytHint.style.color = '#047857';
        ytHint.textContent =
          info.igMeta || info.fbMeta
            ? '✓ Valid ' + platformLabel + ' link attached. Enter Title/Creator if the post is login-gated.'
            : '✓ Valid ' + platformLabel + ' link attached — clicking opens the video player.';
      }
    };

    const updateYoutubeHint = () => {
      if (!ytHint || !ytInput) return;
      const val = ytInput.value.trim();
      if (!val) {
        lastLookedUpVidKey = '';
        ytHint.style.color = '#64748b';
        ytHint.textContent = 'Paste a YouTube, Vimeo, Instagram, or Facebook link to auto-fill title and creator.';
        return;
      }
      const vidKey = getUrlMediaKey(val);
      if (vidKey) {
        const label = getPlatformLabel(val);
        ytHint.style.color = '#047857';
        ytHint.textContent = '✓ Valid ' + label + ' link detected — loading title and creator details...';
        if (ytLookupTimer) clearTimeout(ytLookupTimer);
        ytLookupTimer = setTimeout(() => { lookupAndFillVideoChannel(val, true, false); }, 180);
      } else {
        ytHint.style.color = '#b45309';
        ytHint.textContent = 'Use a valid YouTube, Vimeo, Instagram, Facebook, or direct video URL.';
      }
    };

    if (ytInput) {
      ytInput.oninput = updateYoutubeHint;
      ytInput.onpaste = () => {
        setTimeout(() => lookupAndFillVideoChannel(ytInput.value.trim(), true, false), 20);
      };
      if (ytInput.value.trim()) {
        const hasValidVid = Boolean(getUrlMediaKey(ytInput.value.trim()));
        if (hasValidVid && (!titleInput.value.trim() || !chNameInput?.value.trim() || !chUrlInput?.value.trim())) {
          lookupAndFillVideoChannel(ytInput.value.trim(), true, true);
        } else if (hasValidVid && ytHint) {
          ytHint.style.color = '#047857';
          ytHint.textContent = '✓ Valid ' + getPlatformLabel(ytInput.value.trim()) + ' clip attached — clicking opens the video player.';
        }
      } else {
        updateYoutubeHint();
      }
    }
    if (chUrlInput && chNameInput) {
      chUrlInput.onblur = () => {
        if (!chNameInput.value.trim() && chUrlInput.value.trim()) {
          const derived = deriveChannelLabelFromUrl(chUrlInput.value.trim());
          if (derived) chNameInput.value = derived;
        }
      };
    }

    const toggleTagInInput = (tagName: string) => {
      const parts = tagsInput.value.split(',').map(t => t.trim().replace(/^#/, '')).filter(Boolean);
      const idx = parts.findIndex(t => t.toLowerCase() === tagName.toLowerCase());
      if (idx >= 0) {
        parts.splice(idx, 1);
      } else {
        parts.push(tagName);
      }
      tagsInput.value = parts.join(', ');
      renderQuickTagChips();
    };

    const renderQuickTagChips = () => {
      const currentTagsLower = new Set(
        tagsInput.value.split(',').map(t => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean)
      );

      const recentTags = ctx.getRecentDrillTags();
      if (recentSection && recentWrap) {
        if (recentTags.length > 0) {
          recentSection.style.display = 'block';
          recentWrap.innerHTML = recentTags.map(tagLabel => {
            const isActive = currentTagsLower.has(tagLabel.toLowerCase());
            return '<button type="button" class="quick-tag-btn recent-tag-chip' + (isActive ? ' active' : '') + '" data-tag="' + escapeHtml(tagLabel) + '">' +
              (isActive ? '&#10003; #' : '+ #') + escapeHtml(tagLabel) +
            '</button>';
          }).join('');
          recentWrap.querySelectorAll('.quick-tag-btn').forEach(chipBtn => {
            (chipBtn as HTMLElement).onclick = () => toggleTagInInput(chipBtn.getAttribute('data-tag') || '');
          });
        } else {
          recentSection.style.display = 'none';
        }
      }

      if (!quickWrap) return;
      const existingItemTags: unknown[] = Array.isArray(d.tags) ? d.tags : [];
      const knownLower = new Set<string>(
        DRILL_QUICK_TAG_GROUPS.flatMap(g => g.tags).map(t => t.toLowerCase())
      );
      const extraTags: string[] = Array.from(
        new Set<string>(
          existingItemTags
            .map((t: unknown) => String(t || '').trim())
            .filter((t: string) => Boolean(t) && !knownLower.has(t.toLowerCase()))
        )
      );
      const subCatVal = subCatInput ? subCatInput.value.trim() : '';
      const groupsToRender = getSortedQuickTagGroups(subCatVal, extraTags);

      quickWrap.innerHTML = groupsToRender
        .map(g => {
          const isMatch = Boolean(g.isMatchedSubCategory);
          const chipsHtml = g.tags
            .map(tagLabel => {
              const isActive = currentTagsLower.has(tagLabel.toLowerCase());
              return '<button type="button" class="quick-tag-btn' + (isActive ? ' active' : '') + '" data-tag="' + escapeHtml(tagLabel) + '">' + (isActive ? '&#10003; #' : '+ #') + escapeHtml(tagLabel) + '</button>';
            })
            .join('');
          const addAllBtn = isMatch ? '<button type="button" class="drill-subcat-add-all-btn" data-subcat-group="' + escapeHtml(g.group) + '">+ Add All ' + escapeHtml(g.group) + '</button>' : '';
          return '<div class="drill-quick-tag-group' + (isMatch ? ' is-subcat-match' : '') + '"><div class="drill-quick-tag-group-head"><div class="drill-quick-tag-group-title">' + escapeHtml(g.group) + (isMatch ? ' (Sub-Category Match)' : '') + '</div>' + addAllBtn + '</div><div style="display:flex;flex-wrap:wrap;gap:5px;">' + chipsHtml + '</div></div>';
        })
        .join('');

      quickWrap.querySelectorAll('.quick-tag-btn').forEach(chipBtn => {
        (chipBtn as HTMLElement).onclick = () => toggleTagInInput(chipBtn.getAttribute('data-tag') || '');
      });
      quickWrap.querySelectorAll('.drill-subcat-add-all-btn').forEach(allBtn => {
        (allBtn as HTMLElement).onclick = () => {
          const grpName = allBtn.getAttribute('data-subcat-group') || '';
          const grp = groupsToRender.find(x => x.group === grpName);
          if (!grp) return;
          const parts = tagsInput.value.split(',').map(t => t.trim().replace(/^#/, '')).filter(Boolean);
          grp.tags.forEach(t => { if (!parts.some(p => p.toLowerCase() === t.toLowerCase())) parts.push(t); });
          tagsInput.value = parts.join(', ');
          renderQuickTagChips();
        };
      });
    };

    tagsInput.oninput = renderQuickTagChips;
    if (subCatInput) subCatInput.oninput = renderQuickTagChips;
    renderQuickTagChips();
    modal.classList.add('open');
    setTimeout(() => titleInput.focus(), 40);
  }

  function bindDrillEditModalEvents(): void {
    const closeDrillEditBtn = document.getElementById('closeDrillEditModalBtn');
    const cancelDrillEditBtn = document.getElementById('cancelDrillEditModalBtn');
    const saveDrillEditBtn = document.getElementById('saveDrillEditModalBtn');
    const saveDrillAndAddSessionBtn = document.getElementById('saveDrillAndAddToSessionBtn');
    const deleteDrillBtn = document.getElementById('deleteDrillModalBtn');

    if (closeDrillEditBtn) closeDrillEditBtn.onclick = closeDrillEditor;
    if (cancelDrillEditBtn) cancelDrillEditBtn.onclick = closeDrillEditor;
    if (deleteDrillBtn) {
      deleteDrillBtn.onclick = () => {
        if (!state.activeEditingDrillItem || !canModifyDrillItem(state.activeEditingDrillItem)) return;
        if (!state.pendingDeleteDrillConfirm) {
          state.pendingDeleteDrillConfirm = true;
          deleteDrillBtn.textContent = 'Confirm Delete?';
          return;
        }
        const deletedTitle = state.activeEditingDrillItem.title || 'Drill';
        state.activeEditingDrillItem.deleted = true;
        state.activeEditingDrillItem.updatedAt = Date.now();
        if (!ctx.getIsClubAdmin() && typeof ctx.markHeadCoachDrillWritePending === 'function') {
          ctx.markHeadCoachDrillWritePending();
        }
        closeDrillEditor();
        ctx.persistCurrentTeamState({ immediate: true });
        ctx.renderDrillLibrary();
        ctx.renderInBuilderDrillDrawerList();
        ctx.updateWorkspaceBadges();
        ctx.showToast('Deleted "' + deletedTitle + '" from Drill Library.');
      };
    }

    const handleSaveDrillClick = (alsoAddToSession: boolean) => {
      const isCreateMode = state.activeDrillModalMode === 'create' || !state.activeEditingDrillItem;
      if (!canModifyDrillItem(isCreateMode ? null : state.activeEditingDrillItem)) return;

      const titleEl = document.getElementById('modalDrillTitleInput') as HTMLInputElement | null;
      const catEl = document.getElementById('modalDrillCategoryInput') as HTMLSelectElement | null;
      const subCatEl = document.getElementById('modalDrillSubCategoryInput') as HTMLInputElement | null;
      const durEl = document.getElementById('modalDrillDurationInput') as HTMLInputElement | null;
      const driveSelEl = document.getElementById('modalDrillDriveFileSelect') as HTMLSelectElement | null;
      const gifInpEl = document.getElementById('modalDrillGifUrlInput') as HTMLInputElement | null;
      const ytEl = document.getElementById('modalDrillYoutubeUrlInput') as HTMLInputElement | null;
      const chNameEl = document.getElementById('modalDrillChannelNameInput') as HTMLInputElement | null;
      const chUrlEl = document.getElementById('modalDrillChannelUrlInput') as HTMLInputElement | null;
      const tagsEl = document.getElementById('modalDrillTagsInput') as HTMLInputElement | null;
      const pointsEl = document.getElementById('modalDrillPointsInput') as HTMLTextAreaElement | null;
      const notesEl = document.getElementById('modalDrillNotesInput') as HTMLTextAreaElement | null;
      const audioSel = document.getElementById('modalDrillDefaultAudioSelect') as HTMLSelectElement | null;
      const nextDefaultMuted = audioSel ? audioSel.value !== 'audio' : true;

      const newTitle = (titleEl?.value || '').trim();
      const newCat = (catEl?.value || '').trim() || 'Technical';
      const newSubCat = (subCatEl?.value || '').trim();
      const newDur = parseInt(durEl?.value || '15', 10);
      const rawSelectedDrive = (driveSelEl?.value || '').trim();
      const selectedDriveId = rawSelectedDrive && !rawSelectedDrive.startsWith('local:') ? rawSelectedDrive : '';
      const rawGifInput = (gifInpEl?.value || '').trim();
      const rawYtUrl = (ytEl?.value || '').trim();
      const rawChannelName = (chNameEl?.value || '').trim();
      const rawChannelUrl = (chUrlEl?.value || '').trim();
      const rawTags = tagsEl?.value || '';
      const newPoints = pointsEl?.value || '';
      const newNotes = notesEl?.value || '';
      const preservedExtraLinks = (!isCreateMode && state.activeEditingDrillItem && state.activeEditingDrillItem.extraLinks) ? state.activeEditingDrillItem.extraLinks : '';

      if (!newTitle) {
        ctx.showToast('Please enter a drill title.');
        titleEl?.focus();
        return;
      }
      if (
        rawGifInput &&
        (extractYouTubeMeta(rawGifInput) ||
          extractVimeoMeta(rawGifInput) ||
          extractInstagramMeta(rawGifInput) ||
          extractFacebookMeta(rawGifInput) ||
          isDirectVideoFile(rawGifInput))
      ) {
        ctx.showToast('Use the Video / Social Link field for video links, or enter a GIF / Drive image link above.');
        gifInpEl?.focus();
        return;
      }

      const ytMetaVal = rawYtUrl ? extractYouTubeMeta(rawYtUrl) : null;
      const vimeoMetaVal = rawYtUrl && !ytMetaVal ? extractVimeoMeta(rawYtUrl) : null;
      const igMetaVal = rawYtUrl && !ytMetaVal && !vimeoMetaVal ? extractInstagramMeta(rawYtUrl) : null;
      const fbMetaVal = rawYtUrl && !ytMetaVal && !vimeoMetaVal && !igMetaVal ? extractFacebookMeta(rawYtUrl) : null;
      const directVideoVal =
        rawYtUrl && !ytMetaVal && !vimeoMetaVal && !igMetaVal && !fbMetaVal ? isDirectVideoFile(rawYtUrl) : false;
      if (rawYtUrl && !ytMetaVal && !vimeoMetaVal && !igMetaVal && !fbMetaVal && !directVideoVal) {
        ctx.showToast('Enter a valid YouTube, Vimeo, Instagram, Facebook, or direct video URL.');
        ytEl?.focus();
        return;
      }

      const safeChannelUrl = rawChannelUrl ? sanitizeExternalHttpUrl(rawChannelUrl) : '';
      if (rawChannelUrl && !safeChannelUrl) {
        ctx.showToast('Enter a valid channel or creator URL (YouTube, Instagram, or Facebook).');
        chUrlEl?.focus();
        return;
      }

      const extractedDriveId = rawGifInput ? extractGoogleDriveFileId(rawGifInput) : '';
      const finalDriveId = selectedDriveId || extractedDriveId || '';
      const driveFilesList = getDrillMediaDriveIndex().files;
      const matchedDriveEntry = finalDriveId ? driveFilesList.find(f => f.id === finalDriveId) : null;
      const isKeepingPrevDrive = Boolean(
        !isCreateMode &&
          finalDriveId &&
          state.activeEditingDrillItem &&
          finalDriveId === String(state.activeEditingDrillItem.driveFileId || '')
      );
      const finalDriveFolderId = matchedDriveEntry?.folderId ||
        (isKeepingPrevDrive ? String(state.activeEditingDrillItem?.driveFolderId || '') : finalDriveId ? getDrillMediaDriveConfig().folderId : '');
      const finalDriveFileName = matchedDriveEntry?.name ||
        (isKeepingPrevDrive ? String(state.activeEditingDrillItem?.driveFileName || '') : '');
      const finalGifUrl = rawGifInput || (finalDriveId ? getPrimaryDriveGifUrl(finalDriveId) : '');

      const parsedTags = Array.from(new Set(
        rawTags.split(/[,#]+/).map(t => t.trim()).filter(Boolean)
      ));
      ctx.rememberRecentDrillTags(parsedTags);

      const resolvedChannelName =
        rawChannelName ||
        (igMetaVal && igMetaVal.creatorHandle) ||
        (fbMetaVal && fbMetaVal.creatorSlug) ||
        (safeChannelUrl ? deriveChannelLabelFromUrl(safeChannelUrl) : '');
      const resolvedChannelUrl =
        safeChannelUrl ||
        (igMetaVal && igMetaVal.creatorUrl) ||
        (fbMetaVal && fbMetaVal.creatorUrl) ||
        '';
      const modalEl = document.getElementById('drillEditModal');
      const resolvedThumbUrl = sanitizeExternalHttpUrl((modalEl && modalEl.dataset.pendingThumbUrl) || '');

      const cleanDuration = (!isNaN(newDur) && newDur > 0) ? newDur : 15;
      const parsedVariations: Array<{ id: string; label: string; url: string }> = [];
      const seenVarUrls = new Set<string>();
      let savedVideoUrl = ytMetaVal
        ? ytMetaVal.watchUrl
        : vimeoMetaVal
          ? sanitizeExternalHttpUrl(rawYtUrl)
          : igMetaVal
            ? igMetaVal.watchUrl
            : fbMetaVal
              ? fbMetaVal.watchUrl
              : directVideoVal
                ? sanitizeExternalHttpUrl(rawYtUrl)
                : '';
      if (savedVideoUrl) seenVarUrls.add(canonicalDrillMediaId(savedVideoUrl));

      for (let rIdx = 0; rIdx < state.variationRows.length; rIdx++) {
        const row = state.variationRows[rIdx];
        const vUrl = (row.url || '').trim();
        if (!vUrl) continue;
        const vYt = extractYouTubeMeta(vUrl);
        const vVim = !vYt ? extractVimeoMeta(vUrl) : null;
        const vIg = !vYt && !vVim ? extractInstagramMeta(vUrl) : null;
        const vFb = !vYt && !vVim && !vIg ? extractFacebookMeta(vUrl) : null;
        const vFile = !vYt && !vVim && !vIg && !vFb ? isDirectVideoFile(vUrl) : false;
        if (!vYt && !vVim && !vIg && !vFb && !vFile) {
          ctx.showToast('Variation ' + (rIdx + 2) + ' needs a valid YouTube, Vimeo, Instagram, Facebook, or video URL.');
          const badInp = document.querySelector('.drill-var-url-input[data-var-row-idx="' + rIdx + '"]') as HTMLInputElement | null;
          badInp?.focus();
          return;
        }
        const normalizedVarUrl = vYt
          ? vYt.watchUrl
          : vIg
            ? vIg.watchUrl
            : vFb
              ? vFb.watchUrl
              : sanitizeExternalHttpUrl(vUrl);
        const canonKey = canonicalDrillMediaId(normalizedVarUrl);
        if (!normalizedVarUrl || seenVarUrls.has(canonKey)) continue;
        seenVarUrls.add(canonKey);
        const cleanLabel = (row.label || '').trim() || ('Variation ' + (parsedVariations.length + 2));
        if (!savedVideoUrl) {
          savedVideoUrl = normalizedVarUrl;
        } else {
          parsedVariations.push({
            id: 'var_' + Date.now() + '_' + rIdx,
            label: cleanLabel,
            url: normalizedVarUrl
          });
        }
      }

      if (!ctx.getIsClubAdmin() && typeof ctx.markHeadCoachDrillWritePending === 'function') {
        ctx.markHeadCoachDrillWritePending();
      }

      if (isCreateMode) {
        const creatorEmail = typeof ctx.getCurrentUserEmail === 'function' ? String(ctx.getCurrentUserEmail() || '').trim().toLowerCase() : '';
        const createdDrill = {
          id: 'custom_drill_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          title: newTitle,
          category: newCat,
          subCategory: newSubCat,
          duration: cleanDuration,
          tags: parsedTags,
          gifUrl: finalGifUrl,
          ...(finalDriveId ? { driveFileId: finalDriveId } : {}),
          ...(finalDriveFolderId ? { driveFolderId: finalDriveFolderId } : {}),
          ...(finalDriveFileName ? { driveFileName: finalDriveFileName } : {}),
          youtubeUrl: savedVideoUrl,
          videoUrl: savedVideoUrl,
          ...(resolvedThumbUrl ? { thumbUrl: resolvedThumbUrl } : {}),
          defaultMuted: nextDefaultMuted,
          videoVariations: parsedVariations,
          channelName: resolvedChannelName,
          channelUrl: resolvedChannelUrl,
          extraLinks: '',
          coachingPoints: newPoints,
          notes: newNotes,
          isCustomAdded: true,
          customEdited: true,
          createdByEmail: creatorEmail,
          updatedAt: Date.now()
        };
        ctx.getDrillLibrary().unshift(createdDrill);
        closeDrillEditor();
        ctx.persistCurrentTeamState({ immediate: true });
        const team = typeof ctx.getActiveTeamName === 'function' ? ctx.getActiveTeamName() : '';
        const today = new Date().toISOString().slice(0, 10);
        ctx.publishActivityNotification?.({ kind: 'drill_posted', teamName: team, entityId: String(createdDrill.id), entityType: 'drill', title: 'New Drill Posted: ' + createdDrill.title, eventDate: today, targetRoles: ['Club Admin', 'Head Coach', 'Assistant Coach'], requiredLibraryAccess: 'drills' });
        if (savedVideoUrl) ctx.publishActivityNotification?.({ kind: 'video_posted', teamName: team, entityId: String(createdDrill.id), entityType: 'video', title: 'New Training Video: ' + createdDrill.title, eventDate: today, targetRoles: ['Player', 'Team Manager'], requiredLibraryAccess: 'videos' });
        ctx.renderDrillLibrary(); ctx.renderInBuilderDrillDrawerList(); ctx.updateWorkspaceBadges();
        if (alsoAddToSession && typeof ctx.appendDrillToCurrentSession === 'function') {
          const added = ctx.appendDrillToCurrentSession(createdDrill);
          if (added && typeof ctx.switchTab === 'function') ctx.switchTab('builder');
          ctx.showToast(added ? 'Added "' + createdDrill.title + '" to Drill Library and Session Plan!' : 'Added "' + createdDrill.title + '" to Drill Library!');
        } else {
          ctx.showToast('Added "' + createdDrill.title + '" to Drill Library!');
        }
      } else {
        state.activeEditingDrillItem.title = newTitle;
        state.activeEditingDrillItem.category = newCat;
        state.activeEditingDrillItem.subCategory = newSubCat;
        state.activeEditingDrillItem.duration = cleanDuration;
        state.activeEditingDrillItem.gifUrl = finalGifUrl;
        state.activeEditingDrillItem.driveFileId = finalDriveId;
        state.activeEditingDrillItem.driveFolderId = finalDriveFolderId;
        state.activeEditingDrillItem.driveFileName = finalDriveFileName;
        state.activeEditingDrillItem.youtubeUrl = savedVideoUrl;
        state.activeEditingDrillItem.videoUrl = savedVideoUrl;
        if (resolvedThumbUrl) state.activeEditingDrillItem.thumbUrl = resolvedThumbUrl;
        state.activeEditingDrillItem.defaultMuted = nextDefaultMuted;
        state.activeEditingDrillItem.videoVariations = parsedVariations;
        state.activeEditingDrillItem.channelName = resolvedChannelName;
        state.activeEditingDrillItem.channelUrl = resolvedChannelUrl;
        state.activeEditingDrillItem.extraLinks = preservedExtraLinks;
        state.activeEditingDrillItem.tags = parsedTags;
        state.activeEditingDrillItem.coachingPoints = newPoints;
        state.activeEditingDrillItem.notes = newNotes;
        state.activeEditingDrillItem.customEdited = true;
        state.activeEditingDrillItem.updatedAt = Date.now();

        closeDrillEditor();
        ctx.persistCurrentTeamState({ immediate: true });
        ctx.renderDrillLibrary();
        ctx.renderInBuilderDrillDrawerList();
        ctx.updateWorkspaceBadges();
        ctx.showToast('Saved drill info, variations & links!');
      }
    };

    if (saveDrillEditBtn) {
      saveDrillEditBtn.onclick = () => handleSaveDrillClick(false);
    }
    if (saveDrillAndAddSessionBtn) {
      saveDrillAndAddSessionBtn.onclick = () => handleSaveDrillClick(true);
    }
  }

  return {
    openAdminDrillMetadataModal,
    closeDrillEditor,
    bindDrillEditModalEvents
  };
}
