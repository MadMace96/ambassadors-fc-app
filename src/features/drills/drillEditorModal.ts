import {
  getDrillMediaDriveConfig,
  getDrillMediaDriveIndex,
  getPrimaryDriveGifUrl
} from '../../core/drillMediaResolver.ts';
import { hydrateDriveImagesInContainer } from '../../core/driveOAuthClient.ts';
import { DRILL_QUICK_TAG_GROUPS } from '../../shared/constants.ts';
import {
  canonicalDrillMediaId,
  deriveChannelLabelFromUrl,
  escapeHtml,
  extractGoogleDriveFileId,
  extractVimeoMeta,
  extractYouTubeMeta,
  getDrillVideoMeta,
  getDrillVideoUrl,
  getDrillVideoVariations,
  isDirectVideoFile,
  resolveDrillMediaCandidates,
  sanitizeExternalHttpUrl
} from '../../shared/utils/index.ts';
import { fetchYouTubeChannelMeta } from './curriculumAnalytics.ts';
import { mountBulletEditor } from '../session-builder/bulletEditor.ts';

export interface DrillEditorModalContext {
  getIsClubAdmin: () => boolean;
  getDrillLibrary: () => any[];
  rememberRecentDrillTags: (tagsList: string[]) => void;
  getRecentDrillTags: () => string[];
  persistCurrentTeamState: (opts?: any) => void;
  renderDrillLibrary: () => void;
  renderInBuilderDrillDrawerList: () => void;
  updateWorkspaceBadges: () => void;
  showToast: (msg: string) => void;
}

export function loadRecentDrillTagsMemory(): string[] {
  try {
    const storedRecentTags = JSON.parse(localStorage.getItem('afc_recent_drill_tags') || '[]');
    if (Array.isArray(storedRecentTags)) return storedRecentTags;
  } catch (e) {}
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
  } catch (e) {}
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
        const isValid = !cleanUrl || Boolean(extractYouTubeMeta(cleanUrl) || extractVimeoMeta(cleanUrl) || isDirectVideoFile(cleanUrl));
        return (
          '<div class="drill-variation-editor-row" data-var-row-idx="' + rIdx + '" style="background:#ffffff;border:1px solid ' + (isValid ? '#cbd5e1' : '#f59e0b') + ';border-radius:8px;padding:7px 8px;display:grid;grid-template-columns:155px 1fr auto;gap:6px;align-items:center;">' +
            '<input type="text" class="input drill-var-label-input" data-var-row-idx="' + rIdx + '" value="' + escapeHtml(row.label) + '" placeholder="Variation ' + (rIdx + 2) + ' label" style="font-size:0.78rem;padding:6px 8px;">' +
            '<input type="url" class="input drill-var-url-input" data-var-row-idx="' + rIdx + '" value="' + escapeHtml(row.url) + '" placeholder="https://youtube.com/watch?v=... or https://vimeo.com/..." style="font-size:0.78rem;padding:6px 8px;">' +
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
          const ok = !val || Boolean(extractYouTubeMeta(val) || extractVimeoMeta(val) || isDirectVideoFile(val));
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

  function openAdminDrillMetadataModal(drillItem: any = null): void {
    if (!ctx.getIsClubAdmin()) return;
    const modal = document.getElementById('drillEditModal');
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
    const deleteBtn = document.getElementById('deleteDrillModalBtn');
    if (!modal || !titleInput || !tagsInput) return;

    const isCreateMode = !drillItem;
    state.activeDrillModalMode = isCreateMode ? 'create' : 'edit';
    state.activeEditingDrillItem = drillItem || null;
    state.pendingDeleteDrillConfirm = false;

    if (modalTitleEl) modalTitleEl.textContent = isCreateMode ? 'Add New Drill / Video' : 'Edit Drill, Tags & Links';
    if (modalSubEl) {
      modalSubEl.textContent = isCreateMode
        ? 'Create a new drill with #tags, a Google Drive GIF animation, a video clip, creator tag, and coaching bullets.'
        : 'Update #tags, Google Drive GIF animation, video clip, creator tag, and coaching points. Syncs across all coaches\' devices.';
    }
    if (saveBtn) saveBtn.textContent = isCreateMode ? 'Add Drill to Library' : 'Save Drill Changes';
    if (deleteBtn) {
      deleteBtn.style.display = (!isCreateMode && drillItem && (drillItem.isCustomAdded || drillItem.isMigratedTechnicalVideo)) ? 'inline-flex' : 'none';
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
    const currentDriveId = extractGoogleDriveFileId(d.driveFileId || d.gifUrl || '');
    const sortedDriveFiles = [...driveFiles].sort((a, b) =>
      String((a.subFolder ? a.subFolder + '/' : '') + a.name).localeCompare(
        String((b.subFolder ? b.subFolder + '/' : '') + b.name)
      )
    );
    if (driveFileSel) {
      const hasCurrentInList = Boolean(currentDriveId && sortedDriveFiles.some(f => f.id === currentDriveId));
      const baseLabel =
        sortedDriveFiles.length > 0
          ? '-- Choose Google Drive GIF (' + sortedDriveFiles.length + ' available) --'
          : '-- No Drive GIFs Cached Yet (Paste URL Below) --';
      driveFileSel.innerHTML =
        '<option value="">' +
        escapeHtml(baseLabel) +
        '</option>' +
        (currentDriveId && !hasCurrentInList
          ? '<option value="' +
            escapeHtml(currentDriveId) +
            '">' +
            escapeHtml('Current Linked Drive File: ' + (d.driveFileName || currentDriveId)) +
            '</option>'
          : '') +
        sortedDriveFiles
          .map(
            f =>
              '<option value="' +
              escapeHtml(f.id) +
              '">' +
              escapeHtml((f.subFolder ? f.subFolder + ' / ' : '') + f.name) +
              '</option>'
          )
          .join('');
      driveFileSel.value = currentDriveId || '';
    }
    const rawGifStr = String(d.gifUrl || '').trim();
    const initialGifInputVal =
      rawGifStr && !extractYouTubeMeta(rawGifStr) && !extractVimeoMeta(rawGifStr) && !isDirectVideoFile(rawGifStr)
        ? rawGifStr
        : currentDriveId
          ? getPrimaryDriveGifUrl(currentDriveId)
          : '';
    if (gifUrlInput) gifUrlInput.value = initialGifInputVal;

    const refreshModalGifPreview = () => {
      const selDriveId = (driveFileSel?.value || '').trim();
      const rawVal = (gifUrlInput?.value || '').trim();
      const effDriveId = selDriveId || extractGoogleDriveFileId(rawVal) || '';
      const hasAnyGif = Boolean(selDriveId || rawVal);
      if (clearGifBtn) clearGifBtn.style.display = hasAnyGif ? 'inline-flex' : 'none';

      if (rawVal && (extractYouTubeMeta(rawVal) || extractVimeoMeta(rawVal) || isDirectVideoFile(rawVal))) {
        if (gifHintEl) {
          gifHintEl.style.color = '#b45309';
          gifHintEl.textContent = 'This looks like a video URL — paste video links in the Video Clip section below instead.';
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
          gifHintEl.textContent = 'Select a Drive file above or paste a Google Drive GIF link / image URL.';
        }
        if (gifPreviewWrap) {
          gifPreviewWrap.style.display = 'none';
          gifPreviewWrap.innerHTML = '';
        }
        return;
      }

      const matchedEntry = effDriveId ? driveFiles.find(f => f.id === effDriveId) : null;
      const previewFileName = (matchedEntry && matchedEntry.name) || d.driveFileName || '';
      const resolved = resolveDrillMediaCandidates({
        gifUrl: rawVal,
        driveFileId: effDriveId,
        driveFileName: previewFileName,
        title: titleInput.value.trim() || d.title || ''
      });
      const previewSrc = resolved.candidates[0] || '';
      if (gifHintEl) {
        gifHintEl.style.color = '#047857';
        gifHintEl.textContent = matchedEntry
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
        const pickedId = driveFileSel.value.trim();
        if (gifUrlInput) {
          gifUrlInput.value = pickedId ? getPrimaryDriveGifUrl(pickedId) : '';
        }
        refreshModalGifPreview();
      };
    }
    if (gifUrlInput) {
      gifUrlInput.oninput = () => {
        const typedId = extractGoogleDriveFileId(gifUrlInput.value.trim());
        if (driveFileSel) {
          const matchingOpt = typedId ? Array.from(driveFileSel.options).find(o => o.value === typedId) : null;
          driveFileSel.value = matchingOpt ? matchingOpt.value : '';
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
    if (initialVidMeta) lastLookedUpVidKey = initialVidMeta.kind + ':' + initialVidMeta.id;
    let ytLookupTimer: ReturnType<typeof setTimeout> | null = null;

    const lookupAndFillVideoChannel = async (rawVal: string, forceLookup = false) => {
      const ytMeta = extractYouTubeMeta(rawVal);
      const vimeoMeta = !ytMeta ? extractVimeoMeta(rawVal) : null;
      if (!ytMeta && !vimeoMeta) return;
      const vidKey = ytMeta ? ('youtube:' + ytMeta.id) : ('vimeo:' + vimeoMeta!.id);
      if (!forceLookup && vidKey === lastLookedUpVidKey && chNameInput?.value.trim() && chUrlInput?.value.trim()) {
        return;
      }
      const prevKey = lastLookedUpVidKey;
      lastLookedUpVidKey = vidKey;
      if (ytHint) {
        ytHint.style.color = '#1e4e8c';
        ytHint.textContent = ytMeta
          ? ('✓ Valid YouTube clip (' + ytMeta.id + ') — looking up creator & channel link...')
          : ('✓ Valid Vimeo clip (' + vimeoMeta!.id + ') — looking up creator info...');
      }
      let fetched: { title?: string; authorName?: string; authorUrl?: string } | null = null;
      if (ytMeta) {
        fetched = await fetchYouTubeChannelMeta(ytMeta.watchUrl);
        if (!ytInput || extractYouTubeMeta(ytInput.value.trim())?.id !== ytMeta.id) return;
      } else if (vimeoMeta) {
        try {
          const resp = await fetch('https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(rawVal));
          if (resp.ok) {
            const j = await resp.json();
            fetched = {
              title: String(j.title || '').trim(),
              authorName: String(j.author_name || '').trim(),
              authorUrl: sanitizeExternalHttpUrl(j.author_url || '')
            };
          }
        } catch (e) {}
        if (!ytInput || extractVimeoMeta(ytInput.value.trim())?.id !== vimeoMeta.id) return;
      }
      if (fetched && (fetched.authorName || fetched.authorUrl)) {
        const changedVideo = prevKey !== vidKey;
        if (chNameInput && (changedVideo || !chNameInput.value.trim())) {
          chNameInput.value = fetched.authorName || '';
        }
        if (chUrlInput && (changedVideo || !chUrlInput.value.trim())) {
          chUrlInput.value = fetched.authorUrl || '';
        }
        if (isCreateMode && !titleInput.value.trim() && fetched.title) {
          titleInput.value = fetched.title;
        }
        if (ytHint) {
          ytHint.style.color = '#047857';
          ytHint.textContent = '✓ Video clip detected — auto-filled creator "' + (fetched.authorName || 'Channel') + '" & channel URL.';
        }
      } else if (ytHint) {
        ytHint.style.color = '#047857';
        ytHint.textContent = '✓ Valid video clip detected — clicking will open the full-size player.';
      }
    };

    const updateYoutubeHint = () => {
      if (!ytHint || !ytInput) return;
      const val = ytInput.value.trim();
      if (!val) {
        lastLookedUpVidKey = '';
        ytHint.style.color = '#64748b';
        ytHint.textContent = 'Paste a YouTube or Vimeo link to open playback in the full-size video player.';
        return;
      }
      const ytMeta = extractYouTubeMeta(val);
      const vimeoMeta = !ytMeta ? extractVimeoMeta(val) : null;
      const directFileOk = !ytMeta && !vimeoMeta ? isDirectVideoFile(val) : false;
      if (ytMeta || vimeoMeta || directFileOk) {
        ytHint.style.color = '#047857';
        if (directFileOk) {
          ytHint.textContent = '✓ Direct video file detected — will open inside the large video player.';
        } else {
          ytHint.textContent = '✓ Valid ' + (ytMeta ? 'YouTube' : 'Vimeo') + ' clip detected — loading creator details...';
          if (ytLookupTimer) clearTimeout(ytLookupTimer);
          ytLookupTimer = setTimeout(() => { lookupAndFillVideoChannel(val, true); }, 180);
        }
      } else {
        ytHint.style.color = '#b45309';
        ytHint.textContent = 'Use a valid youtube.com, youtu.be, vimeo.com, or direct video (.mp4/.webm) URL.';
      }
    };
    if (ytInput) {
      ytInput.oninput = updateYoutubeHint;
      ytInput.onpaste = () => {
        setTimeout(() => lookupAndFillVideoChannel(ytInput.value.trim(), true), 20);
      };
      if (ytInput.value.trim()) {
        const vTrim = ytInput.value.trim();
        const hasValidVid = extractYouTubeMeta(vTrim) || extractVimeoMeta(vTrim) || isDirectVideoFile(vTrim);
        if ((extractYouTubeMeta(vTrim) || extractVimeoMeta(vTrim)) && (!chNameInput?.value.trim() || !chUrlInput?.value.trim())) {
          lookupAndFillVideoChannel(vTrim, true);
        } else if (hasValidVid && ytHint) {
          ytHint.style.color = '#047857';
          ytHint.textContent = '✓ Valid video clip attached — clicking opens the full-size video player.';
        }
      } else {
        updateYoutubeHint();
      }
    }
    if (chUrlInput && chNameInput) {
      chUrlInput.onblur = () => {
        if (!chNameInput.value.trim() && chUrlInput.value.trim()) {
          const derived = deriveChannelLabelFromUrl(chUrlInput.value.trim()).replace(/^@/, '');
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
      const groupsToRender = extraTags.length
        ? [...DRILL_QUICK_TAG_GROUPS, { group: 'Custom', tags: extraTags }]
        : DRILL_QUICK_TAG_GROUPS;

      quickWrap.innerHTML = groupsToRender
        .map(g => {
          const chipsHtml = g.tags
            .map(tagLabel => {
              const isActive = currentTagsLower.has(tagLabel.toLowerCase());
              return (
                '<button type="button" class="quick-tag-btn' +
                (isActive ? ' active' : '') +
                '" data-tag="' +
                escapeHtml(tagLabel) +
                '">' +
                (isActive ? '&#10003; #' : '+ #') +
                escapeHtml(tagLabel) +
                '</button>'
              );
            })
            .join('');
          return (
            '<div class="drill-quick-tag-group">' +
              '<div class="drill-quick-tag-group-title">' + escapeHtml(g.group) + '</div>' +
              '<div style="display:flex;flex-wrap:wrap;gap:5px;">' + chipsHtml + '</div>' +
            '</div>'
          );
        })
        .join('');

      quickWrap.querySelectorAll('.quick-tag-btn').forEach(chipBtn => {
        (chipBtn as HTMLElement).onclick = () => toggleTagInInput(chipBtn.getAttribute('data-tag') || '');
      });
    };

    tagsInput.oninput = renderQuickTagChips;
    renderQuickTagChips();
    modal.classList.add('open');
    setTimeout(() => titleInput.focus(), 40);
  }

  function bindDrillEditModalEvents(): void {
    const closeDrillEditBtn = document.getElementById('closeDrillEditModalBtn');
    const cancelDrillEditBtn = document.getElementById('cancelDrillEditModalBtn');
    const saveDrillEditBtn = document.getElementById('saveDrillEditModalBtn');
    const deleteDrillBtn = document.getElementById('deleteDrillModalBtn');

    if (closeDrillEditBtn) closeDrillEditBtn.onclick = closeDrillEditor;
    if (cancelDrillEditBtn) cancelDrillEditBtn.onclick = closeDrillEditor;
    if (deleteDrillBtn) {
      deleteDrillBtn.onclick = () => {
        if (!ctx.getIsClubAdmin() || !state.activeEditingDrillItem) return;
        if (!state.pendingDeleteDrillConfirm) {
          state.pendingDeleteDrillConfirm = true;
          deleteDrillBtn.textContent = 'Confirm Delete?';
          return;
        }
        const deletedTitle = state.activeEditingDrillItem.title || 'Drill';
        state.activeEditingDrillItem.deleted = true;
        state.activeEditingDrillItem.updatedAt = Date.now();
        closeDrillEditor();
        ctx.persistCurrentTeamState();
        ctx.renderDrillLibrary();
        ctx.renderInBuilderDrillDrawerList();
        ctx.updateWorkspaceBadges();
        ctx.showToast('Deleted "' + deletedTitle + '" from Drill Library.');
      };
    }

    if (saveDrillEditBtn) {
      saveDrillEditBtn.onclick = () => {
        if (!ctx.getIsClubAdmin()) return;
        const isCreateMode = state.activeDrillModalMode === 'create' || !state.activeEditingDrillItem;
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
        const selectedDriveId = (driveSelEl?.value || '').trim();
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
        if (rawGifInput && (extractYouTubeMeta(rawGifInput) || extractVimeoMeta(rawGifInput) || isDirectVideoFile(rawGifInput))) {
          ctx.showToast('Use the Video Clip field for YouTube/Vimeo/video links, or enter a GIF / Drive image link above.');
          gifInpEl?.focus();
          return;
        }
        const ytMetaVal = rawYtUrl ? extractYouTubeMeta(rawYtUrl) : null;
        const vimeoMetaVal = (rawYtUrl && !ytMetaVal) ? extractVimeoMeta(rawYtUrl) : null;
        const directVideoVal = (rawYtUrl && !ytMetaVal && !vimeoMetaVal) ? isDirectVideoFile(rawYtUrl) : false;
        if (rawYtUrl && !ytMetaVal && !vimeoMetaVal && !directVideoVal) {
          ctx.showToast('Enter a valid YouTube, Vimeo, or direct video (.mp4/.webm) URL.');
          ytEl?.focus();
          return;
        }
        const safeChannelUrl = rawChannelUrl ? sanitizeExternalHttpUrl(rawChannelUrl) : '';
        if (rawChannelUrl && !safeChannelUrl) {
          ctx.showToast('Enter a valid channel web URL (e.g. https://www.youtube.com/@JonerFootball).');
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

        const resolvedChannelName = rawChannelName || (safeChannelUrl ? deriveChannelLabelFromUrl(safeChannelUrl).replace(/^@/, '') : '');
        const cleanDuration = (!isNaN(newDur) && newDur > 0) ? newDur : 15;
        const parsedVariations: Array<{ id: string; label: string; url: string }> = [];
        const seenVarUrls = new Set<string>();
        let savedVideoUrl = ytMetaVal
          ? ytMetaVal.watchUrl
          : vimeoMetaVal
            ? sanitizeExternalHttpUrl(rawYtUrl)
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
          const vFile = !vYt && !vVim ? isDirectVideoFile(vUrl) : false;
          if (!vYt && !vVim && !vFile) {
            ctx.showToast('Variation ' + (rIdx + 2) + ' needs a valid YouTube, Vimeo, or video URL.');
            const badInp = document.querySelector('.drill-var-url-input[data-var-row-idx="' + rIdx + '"]') as HTMLInputElement | null;
            badInp?.focus();
            return;
          }
          const normalizedVarUrl = vYt ? vYt.watchUrl : sanitizeExternalHttpUrl(vUrl);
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

        if (isCreateMode) {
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
            defaultMuted: nextDefaultMuted,
            videoVariations: parsedVariations,
            channelName: resolvedChannelName,
            channelUrl: safeChannelUrl,
            extraLinks: '',
            coachingPoints: newPoints,
            notes: newNotes,
            isCustomAdded: true,
            customEdited: true,
            updatedAt: Date.now()
          };
          ctx.getDrillLibrary().unshift(createdDrill);
          closeDrillEditor();
          ctx.persistCurrentTeamState();
          ctx.renderDrillLibrary();
          ctx.renderInBuilderDrillDrawerList();
          ctx.updateWorkspaceBadges();
          ctx.showToast('Added "' + createdDrill.title + '" to Drill Library!');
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
          state.activeEditingDrillItem.defaultMuted = nextDefaultMuted;
          state.activeEditingDrillItem.videoVariations = parsedVariations;
          state.activeEditingDrillItem.channelName = resolvedChannelName;
          state.activeEditingDrillItem.channelUrl = safeChannelUrl;
          state.activeEditingDrillItem.extraLinks = preservedExtraLinks;
          state.activeEditingDrillItem.tags = parsedTags;
          state.activeEditingDrillItem.coachingPoints = newPoints;
          state.activeEditingDrillItem.notes = newNotes;
          state.activeEditingDrillItem.customEdited = true;
          state.activeEditingDrillItem.updatedAt = Date.now();

          closeDrillEditor();
          ctx.persistCurrentTeamState();
          ctx.renderDrillLibrary();
          ctx.renderInBuilderDrillDrawerList();
          ctx.updateWorkspaceBadges();
          ctx.showToast('Saved drill info, variations & links!');
        }
      };
    }
  }

  return {
    openAdminDrillMetadataModal,
    closeDrillEditor,
    bindDrillEditModalEvents
  };
}
